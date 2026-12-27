const site = "https://valleyoakcustoms.com";
const products = {
  "design-manager": {
    title: "Valley Oak Design Manager | CNC File Organization for Windows",
    description: "Organize and preview CNC plasma and laser design files, and keep related SheetCam and LightBurn projects together with Valley Oak Design Manager for Windows.",
    image: "design-manager-v1.6-library.png",
    imageAlt: "Valley Oak Design Manager showing its searchable CNC design library",
  },
  shopcam: {
    title: "VOC ShopCam — Free, Open-Source Workshop Time-Lapse Software",
    description: "Record your laser, CNC and fabrication projects using a Raspberry Pi and USB cameras. Browser-based control, automatic video rendering and recording management. Built by a maker, for makers.",
    image: "shopcam-0.6.12-dual-preview.png",
    imageAlt: "VOC ShopCam showing two live workshop camera previews",
  },
};

export function renderSoftwarePages(overview) {
  // Keep the product sections in the overview for legacy fragments and use them
  // as the source for the standalone pages, including download and purchase hooks.
  return Object.entries(products).map(([slug, { title, description, image, imageAlt }]) => {
    const section = overview.match(new RegExp(`^      <section id="${slug}"[^>]*>[\\s\\S]*?^      </section>`, "m"))?.[0];
    const metadata = /^    <meta name="description"[\s\S]*?^    <title>.*<\/title>/m;
    const main = /^    <main>[\s\S]*?^    <\/main>/m;
    if (!section || !metadata.test(overview) || !main.test(overview)) {
      throw new Error(`Unable to render the ${slug} landing page from software.html.`);
    }

    const url = `${site}/software/${slug}`;
    const tags = `    <meta name="description" content="${description}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${site}/assets/software/${image}">
    <meta property="og:image:alt" content="${imageAlt}">
    <meta name="twitter:card" content="summary_large_image">
    <title>${title}</title>`;

    const product = section
      .replace(/(<section [^>]+>)/, '$1\n        <a class="text-link software-overview-link" href="/software">All software</a>')
      .replace(/<h2([^>]*)>(.*?)<\/h2>/, "<h1$1>$2</h1>");
    const html = overview
      .replace(metadata, () => tags)
      .replace(main, () => `    <main>\n${product}\n    </main>`)
      .replace(' href="/software" aria-current="page"', ' href="/software"');
    return [`software/${slug}.html`, html];
  });
}
