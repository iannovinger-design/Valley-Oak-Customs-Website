import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { catalogRevision } from "../netlify/functions/lib/product-inquiry-core.mjs";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("staging publishes software pages and limits the listing marker to production", async t => {
  const fixture = await mkdtemp(path.join(tmpdir(), "voc-public-stage-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const files = await readdir(new URL("../", import.meta.url));
  const stages = files.filter(name => /\.(?:html|ico|json|js|txt|css|xml)$/.test(name) && !name.startsWith("package"));
  for (const name of [...stages, "tools", "products", "assets"]) {
    await cp(new URL("../" + name, import.meta.url), path.join(fixture, name), { recursive: true });
  }
  const build = context => execFileSync(process.execPath, ["tools/stage-public.mjs"], {
    cwd: fixture, env: { ...process.env, NETLIFY: "true", CONTEXT: context, COMMIT_REF: "f".repeat(40),
      VOC_TEST_NOT_PUBLIC: "private fixture value" },
  });
  const output = path.join(fixture, ".public-site");
  const markerFile = path.join(output, "website-build.json");
  build("production");
  const marker = JSON.parse(await readFile(markerFile, "utf8"));
  const listingFiles = ["index.html", "product-inquiry-catalog.json", "sitemap.xml",
    ...(await readdir(path.join(output, "products"))).map(file => "products/" + file),
    ...(await readdir(path.join(output, "assets", "products"))).map(file => "assets/products/" + file)];
  const hashes = await Promise.all(listingFiles.map(async file => [
    file, createHash("sha256").update(await readFile(path.join(output, file))).digest("hex"),
  ]));
  assert.deepEqual(marker, { commit: "f".repeat(40), context: "production", files: Object.fromEntries(hashes) });
  await rm(output, { recursive: true });
  build("deploy-preview");
  await assert.rejects(stat(markerFile), { code: "ENOENT" });

  const overview = await readFile(path.join(output, "software.html"), "utf8");
  const sitemap = await readFile(path.join(output, "sitemap.xml"), "utf8");
  const routes = (await read("netlify.toml")).replaceAll("\r\n", "\n");
  for (const [slug, product, image] of [
    ["design-manager", "Valley Oak Design Manager", "design-manager-v1.6-library.png"],
    ["shopcam", "VOC ShopCam", "shopcam-0.6.12-dual-preview.png"],
  ]) {
    const route = "/software/" + slug;
    const url = "https://valleyoakcustoms.com" + route;
    const html = await readFile(path.join(output, "software", slug + ".html"), "utf8");
    const head = html.split("</head>")[0];
    assert.ok(overview.includes(`href="${route}"`));
    assert.ok(overview.includes(`<section id="${slug}"`));
    assert.ok(routes.includes(`from = "${route}"\n  to = "${route}.html"\n  status = 200`));
    assert.ok(sitemap.includes(`<loc>${url}</loc>`));
    assert.ok(head.includes(`<title>${product}`));
    assert.ok(head.includes(`property="og:title" content="${product}`));
    assert.match(head, /name="description" content="[^"]+"/);
    assert.match(head, /property="og:description" content="[^"]+"/);
    assert.ok(head.includes(`rel="canonical" href="${url}"`));
    assert.ok(head.includes(`property="og:url" content="${url}"`));
    assert.ok(head.includes(`property="og:image" content="https://valleyoakcustoms.com/assets/software/${image}"`));
    assert.ok((await stat(path.join(output, "assets", "software", image))).isFile());
    assert.ok(html.includes('href="/software">All software</a>'));
    assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1);
  }
});

test("only the Product Inquiry entry is packaged as a Netlify Function", async () => {
  const entries = await readdir(new URL("../netlify/functions/", import.meta.url), { withFileTypes: true });
  assert.deepEqual(entries.filter(entry => entry.isFile()).map(entry => entry.name).sort(), ["product-inquiry.mjs"]);
  assert.equal(await stat(new URL("../netlify/functions/lib/product-inquiry-core.mjs", import.meta.url)).then(() => true), true);
});

test("the isolated prototype preserves the Bells listing, page and approved photograph", async () => {
  const [home, page, catalogText, photo] = await Promise.all([
    read("index.html"), read("products/bells-christmas-ornament-voc-ot-008.html"),
    read("product-inquiry-catalog.json"),
    readFile(new URL("../assets/products/bells-christmas-ornament-voc-ot-008-4f7731553369.png", import.meta.url)),
  ]);
  const catalog = JSON.parse(catalogText);
  assert.deepEqual(catalog.find(product => product.sku === "VOC-OT-008"), {
    slug: "bells-christmas-ornament-voc-ot-008",
    productId: "332188eb-35d9-4486-a022-010f7ebde880",
    sku: "VOC-OT-008",
    title: "Wooden Christmas Ornament – Bells",
    price: "10.00",
    quantity: 2,
  });
  assert.match(catalogRevision(catalog), /^[0-9a-f]{64}$/);
  assert.match(home, /data-voc-product-id="332188eb-35d9-4486-a022-010f7ebde880"/);
  assert.match(page, /<h1>Wooden Christmas Ornament – Bells<\/h1>/);
  assert.match(page, /\$10\.00/);
  assert.match(page, /product-inquiry\?slug=bells-christmas-ornament-voc-ot-008/);
  assert.equal(createHash("sha256").update(photo).digest("hex").toUpperCase(),
    "3DBDD4E0500FE0ADB5D17B0C36AD3FF72D9464B379149CE1D23E449E0E9AC716");
});

test("Product Inquiry no longer declares a Native Forms capture surface", async () => {
  const [html, script, entry] = await Promise.all([
    read("product-inquiry.html"), read("script.js"), read("netlify/functions/product-inquiry.mjs"),
  ]);
  const form = html.match(/<form id="product-inquiry-form"[\s\S]*?<\/form>/)?.[0] ?? "";
  assert.match(form, /action="\/api\/product-inquiry"/);
  assert.doesNotMatch(form, /data-netlify|netlify-honeypot|name="product-inquiry"|form-name/);
  for (const name of ["product_name", "sku", "product_id", "displayed_price", "product_page"])
    assert.doesNotMatch(form, new RegExp(`name=["']${name}["']`));
  assert.match(script, /submissionId/);
  assert.match(script, /catalogRevision/);
  assert.match(script, /Content-Type": "application\/json"/);
  assert.doesNotMatch(script, /X-VOC-Inquiry-Forwarded|form-name/);
  assert.match(entry, /path: "\/api\/product-inquiry"/);
  assert.match(entry, /windowLimit: 8/);
  await assert.rejects(stat(new URL("../product-inquiry-submit.html", import.meta.url)), /ENOENT/);
  await assert.rejects(stat(new URL("../netlify/edge-functions/product-inquiry.js", import.meta.url)), /ENOENT/);
});

test("Quote Request and Monogram Quote remain native and separate", async () => {
  const [home, quote, monograms, requestPage] = await Promise.all([
    read("index.html"), read("quote.html"), read("monograms.html"), read("monogram-request.html"),
  ]);
  assert.doesNotMatch(home, /<form\b/);
  assert.match(quote, /<form class="quote-form" name="quote-request" method="POST" data-netlify="true" netlify-honeypot="company" enctype="multipart\/form-data" action="\/">/);
  assert.match(quote, /type="hidden" name="form-name" value="quote-request"/);
  assert.match(quote, /name="reference-image" type="file" accept="image\/\*,\.pdf"/);
  for (const page of [monograms, requestPage]) {
    assert.match(page, /<form class="quote-form" name="monogram-quote" method="POST" data-netlify="true" netlify-honeypot="company" enctype="multipart\/form-data" action="\/"/);
    assert.doesNotMatch(page, /\/api\/product-inquiry/);
  }
});

test("the accepted responsive Product Inquiry presentation remains", async () => {
  const [html, css] = await Promise.all([read("product-inquiry.html"), read("styles.css")]);
  assert.match(html, /What would you like to know\? \(Optional\)/);
  assert.doesNotMatch(html.match(/<textarea[^>]+>/)?.[0] ?? "", /\brequired\b/);
  assert.match(html, /Shipping ZIP code/);
  assert.match(html, /id="product-inquiry-success"/);
  assert.match(css, /@media \(max-width: 780px\)[\s\S]*\.physical-product-layout, \.product-inquiry-layout/);
  assert.match(css, /\.product-inquiry-form input,[^{]+\{[^}]*width:\s*100%[^}]*min-width:\s*0/s);
});
