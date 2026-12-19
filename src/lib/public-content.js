export const siteUrl = 'https://adrafteo.com'
export const siteName = 'Adrafteo'
export const author = { name: 'Antoine Marmol', url: `${siteUrl}/about` }
export const contactEmail = 'adrafteo@gmail.com'
export const logoUrl = `${siteUrl}/icon-512.png`

// One factual definition reused by the landing page, llms.txt and structured data,
// so search engines and AI assistants read the same description everywhere.
export const productSummary = 'Adrafteo is a free web workspace for independent resellers. It combines reusable marketplace listing templates for Vinted, eBay, Depop and other marketplaces with inventory, lot, import shipment, sale and profit tracking, eBay.com new-listing alerts by Telegram or Web Push, and an optional connector that lets Claude read your templates and inventory.'

export const faqItems = [
  { question: 'What is Adrafteo?', answer: 'Adrafteo is a workspace for independent resellers. Save reusable marketplace listing templates, fill in product details, and track inventory, acquisition costs, sales and profit. It also offers eBay.com new-listing alerts and a Claude connector.' },
  { question: 'Which marketplaces can I use Adrafteo with?', answer: 'Listing text is plain text, so you can paste it into Vinted, eBay, Depop, Leboncoin, Vestiaire Collective or any other marketplace. Each inventory item can be tagged with several marketplace platforms. eBay Watch alerts cover eBay.com only.' },
  { question: 'How do reusable listing templates work?', answer: 'Write a title and description with placeholders such as [Brand], [Size] or [Condition]. Fill in the values for each item, review the generated text, then copy it to your marketplace.' },
  { question: 'Does Adrafteo publish listings automatically?', answer: 'No. You review and copy your listing text, then paste it into the marketplace yourself. Adrafteo is an independent tool and is not an official integration with Vinted, eBay or Depop.' },
  { question: 'Does Adrafteo use AI to generate adverts?', answer: 'No. Advert generation replaces variables in your own saved templates in your browser. No AI service is needed for this workflow. If you want, you can connect Claude to your workspace through the optional Adrafteo connector.' },
  { question: 'What inventory information can I track?', answer: 'Track individual items and lots, quantities, purchase costs, acquisition shipping, allocated import shipment costs, target prices, actual sale values and sale costs. Adrafteo uses these values to calculate profit and ROI.' },
  { question: 'Can Adrafteo split import, forwarding and VAT costs across items?', answer: 'Yes. An import shipment can combine forwarder delivery, shipping to your home, a forwarding subscription, VAT and other fees, then allocate the total to the selected items by purchase value, equally per unit, or manually.' },
  { question: 'Can Adrafteo alert me when a new eBay listing appears?', answer: 'Yes. eBay Watch checks your saved eBay.com searches with the official eBay Browse API and sends new matching listings to Telegram or as a Web Push notification. Free accounts can keep up to 3 searches active, checked as often as every 3 minutes.' },
  { question: 'Can I connect Claude to Adrafteo?', answer: 'Yes. Add a custom connector in Claude with the URL https://adrafteo.com/mcp and approve access with your Adrafteo account. Claude can then read your templates and inventory, prepare listings and, with your confirmation, record listing and sale details. It cannot delete data or change purchase costs.' },
  { question: 'Which currencies does Adrafteo support?', answer: 'Amounts are stored in euros and can be displayed and entered in EUR, GBP or USD using live exchange rates, with fallback rates when the rate service is unavailable.' },
  { question: 'Are my templates and inventory public?', answer: 'No. Saved templates, inventory and reusable variables belong to your authenticated account and are protected by per-user database access policies.' },
  { question: 'Is Adrafteo free?', answer: 'All currently available features are included without payment during the beta. Future plans will be communicated before changes to access or pricing.' },
  { question: 'Who makes Adrafteo?', answer: 'Adrafteo is designed and built by Antoine Marmol, an independent developer based in France, with feedback from resellers using the beta.' },
]

// Section bodies are either a paragraph string or a list of blocks:
// a string (paragraph), { list: [] }, { steps: [] }, { code: '' } or { table: { head: [], rows: [[]] } }.
export const articles = {
  '/listing-templates': {
    kind: 'feature',
    label: 'Listing templates',
    title: 'Reusable Marketplace Listing Templates',
    description: 'Save title and description templates, fill in bracket variables, and copy consistent listing text for Vinted, eBay, Depop and other marketplaces.',
    intro: 'Write the repeatable parts once. Use bracket variables for the details that change between products, then review and copy each finished advert.',
    published: '2026-10-26',
    updated: '2026-12-19',
    sections: [
      ['A template you can reuse', 'Start with a title such as “[Brand] [Item] — size [Size]” and a description such as “Condition: [Condition]. Measurements: [Measurements]. Please review the photos before buying.” Keep descriptions accurate for the individual item.'],
      ['Fill the details for each product', 'For Brand = Nike, Item = fleece and Size = M, the title becomes “Nike fleece — size M”. Adrafteo asks for your variables and replaces them in the title and description. Reusable cross variables can prefill familiar details such as your city or usual shipping note.'],
      ['Start from an inventory item', 'Link a template to an inventory item or a lot. When you generate the listing from that item, values whose names match the item fields, such as brand, size or condition, are prefilled.'],
      ['Review, copy and publish yourself', 'Copy the finished title and description to Vinted, eBay, Depop or another marketplace. Adjust the copy and required fields to the platform. Adrafteo does not automatically publish or synchronise your listings.'],
      ['Need inspiration?', 'The listing template examples guide gives ready-to-adapt structures for clothing, sneakers, bundles and electronics.'],
    ],
  },
  '/reseller-inventory': {
    kind: 'feature',
    label: 'Inventory',
    title: 'Inventory Tracking for Independent Resellers',
    description: 'Organise resale items and lots, track acquisition costs and sales, and keep your inventory alongside reusable listing templates.',
    intro: 'Keep items, lots and their costs in the same workspace as your listing templates. See what you own, what you plan to sell and what has sold.',
    published: '2026-10-26',
    updated: '2026-12-19',
    sections: [
      ['Track items and lots', 'Record item details, quantities, condition, status and marketplace platforms. Group purchases into lots while keeping individual item records. Stock views exclude kept, in-transit and sold items.'],
      ['Follow each status', [{ list: ['In transit: bought, not received yet.', 'In stock: received, not listed.', 'To list and Listed: your selling pipeline.', 'Sold: actual sale price and sale costs recorded.', 'Kept: items you decided to keep, excluded from stock.'] }]],
      ['Keep acquisition costs together', 'Track base purchase prices, individual acquisition shipping, allocated lot shipping and additional shipment costs. Lot shipping is shared by physical quantity. Import shipments can allocate additional delivery, forwarding and VAT costs to selected items.'],
      ['Separate plans from completed sales', 'A target sale price is a forecast. Record the actual sale price and sale costs when a sale happens to distinguish potential returns from realised results. Marketplace records are entered by you; they are not automatically synchronised.'],
      ['See the overview', 'The overview summarises stock, money spent, money recovered, realised and potential resale value, and a weekly or monthly cash-flow chart built from your purchase and sale dates.'],
    ],
  },
  '/reseller-profit-tracking': {
    kind: 'feature',
    label: 'Profit tracking',
    title: 'Reseller Profit and ROI Tracking',
    description: 'Understand resale profit using acquisition costs, actual sale values and sale costs. Keep potential returns separate from realised results.',
    intro: 'A sale price alone does not show what an item earned. Track the purchase and acquisition costs alongside marketplace fees and seller-paid delivery.',
    published: '2026-10-26',
    updated: '2026-10-26',
    sections: [
      ['Start with the complete acquisition cost', 'The final purchase cost includes the base purchase price, individual acquisition shipping, allocated lot shipping and allocated shipment costs. Record each acquisition charge once.'],
      ['Subtract sale costs from the sale', 'For an item costing 60 in total, sold for 100 with 18 in sale costs, profit is 100 − 60 − 18 = 22. The 18 might represent a commission of 13 plus 5 shipping to the buyer paid by the seller.'],
      ['Compare profit with the investment', 'ROI is profit divided by final purchase cost, multiplied by 100. In the example, 22 / 60 × 100 = 36.67%. ROI differs from profit margin on revenue, which would be 22 / 100 = 22%. These figures describe the recorded item costs and do not include unrecorded business overheads.'],
    ],
  },
  '/import-shipment-costs': {
    kind: 'feature',
    label: 'Import shipments',
    title: 'Import Shipment, Forwarding and VAT Cost Allocation',
    description: 'Split package forwarding, delivery, subscription and import VAT costs across resale items by value, per unit or manually, so every item shows its true cost.',
    intro: 'Buying abroad through a package forwarder adds costs that arrive after the purchase. Adrafteo groups them in an import shipment and spreads them over the items it contains.',
    published: '2026-12-19',
    updated: '2026-12-19',
    sections: [
      ['Costs an import shipment can hold', [{ list: ['Store-to-forwarder delivery, prefilled from the items’ seller-to-forwarder shipping.', 'Forwarder-to-home delivery.', 'A monthly forwarding subscription.', 'VAT: not applicable, a manual amount, or an automatic rate.', 'Any additional fees, such as handling or customs charges.'] }]],
      ['Choose how to allocate', [{ list: ['By value: each item receives a share proportional to its purchase value.', 'Equal: every selected unit receives the same share.', 'Manual: you type the amount for each item.'] }, 'Allocation is calculated to the cent, and the last item absorbs any rounding so the shares always add up to the shipment total.']],
      ['VAT on goods only by default', 'Automatic VAT is calculated on the base purchase value of the selected goods, excluding seller-to-forwarder delivery, lot shipping and shipment fees. You can type a custom taxable base when your customs declaration uses a different value, or exclude VAT from item cost when you recover it.'],
      ['Final prices update everywhere', 'Allocated costs are added to each item’s final purchase price, so profit and ROI use the full landed cost. Deleting a shipment reverses its allocations. Adding items to a new shipment moves them from In transit to In stock.'],
      ['Worked example', 'The guide on allocating import shipping costs walks through a two-item shipment with VAT, by value and equally.'],
    ],
  },
  '/ebay-watch': {
    kind: 'feature',
    label: 'eBay Watch',
    title: 'eBay New Listing Alerts by Telegram and Web Push',
    description: 'Save eBay.com searches with keywords, excluded words, price, condition and format filters, and get new matching listings on Telegram or by push notification.',
    intro: 'Good deals on eBay go quickly. eBay Watch checks your saved searches for you and alerts you when a new matching listing appears, so you do not have to refresh the results page.',
    published: '2026-12-19',
    updated: '2026-12-19',
    sections: [
      ['Build a precise saved search', [{ list: ['Keywords: by default every keyword must appear in the listing title, because eBay also matches descriptions.', 'Words to exclude, matched as whole words.', 'Minimum and maximum price in US dollars.', 'Condition and format: Buy It Now or auction.', 'Check frequency from every 3 to every 60 minutes.', 'Delivery country and postal code, to hide listings that do not ship there. You can enter a package forwarder address.'] }]],
      ['Get alerted where you are', 'Choose Telegram, Web Push notifications in your browser, or both, and turn each channel on or off. On iPhone, Web Push requires adding Adrafteo to your home screen. Email alerts are not available yet.'],
      ['Only genuinely new listings', 'The first check of a search is silent: listings that already existed are not sent. After that, each new matching listing is notified once. Changing the criteria or reactivating a search starts a new silent check.'],
      ['From alert to inventory', 'Matching listings appear in the Watch tab. When you buy one, add it to your inventory: the price is converted from US dollars to euros at that moment.'],
      ['Limits to know', [{ list: ['eBay Watch covers eBay.com (United States marketplace) only.', 'Free beta accounts can keep up to 3 searches active, checked as often as every 3 minutes.', 'Checks use the official eBay Browse API, without scraping. When demand is high, intervals can be stretched to respect eBay’s daily quota.', 'Shipping costs depend on what eBay returns and are often missing for calculated shipping.', 'Adrafteo is not affiliated with eBay.'] }]],
    ],
    faq: [
      { question: 'Does eBay Watch work on eBay UK, France or Germany?', answer: 'Not yet. eBay Watch searches eBay.com, the United States marketplace, with prices in US dollars. You can enter a package forwarder address as your delivery location.' },
      { question: 'How fast are new eBay listings detected?', answer: 'Each saved search is checked at the frequency you choose, from every 3 to every 60 minutes. When many searches run at once, intervals can be stretched to stay within eBay’s API quota.' },
      { question: 'Why did I not receive alerts for existing listings?', answer: 'The first check of a search is silent on purpose, so you are only alerted about listings published after you started watching.' },
    ],
  },
  '/claude-connector': {
    kind: 'feature',
    label: 'Claude connector',
    title: 'Claude Connector for Reseller Inventory and Templates',
    description: 'Use the Adrafteo MCP connector to let Claude read your inventory, lots, shipments and templates, prepare listings and record sales with your approval.',
    intro: 'Ask Claude questions about your stock, margins or listing templates in plain language. The Adrafteo connector gives Claude secure access to your own workspace, and nothing else.',
    published: '2026-12-19',
    updated: '2026-12-19',
    sections: [
      ['Set it up in two minutes', [{ steps: ['In Claude, open Settings, then Connectors, and add a custom connector.', 'Enter the URL https://adrafteo.com/mcp.', 'Sign in to Adrafteo and approve the access request.', 'Ask Claude something like “Which items have been in stock the longest?”'] }, 'Connected assistants are listed in your Adrafteo account under Connected apps, where you can review them.']],
      ['What Claude can do', [{ list: ['Read your inventory overview, items, lots and import shipments.', 'Search your inventory and read an item in detail.', 'List and read your listing templates.', 'Fill a template to prepare a ready-to-copy listing.', 'Create and edit listing templates.', 'Record listing and sale details on an item: status, prices, fees and notes.'] }]],
      ['What Claude cannot do', [{ list: ['Delete anything.', 'Change purchase or shipment costs.', 'See your password or other accounts.'] }, 'Claude is instructed to ask you before calling a tool that changes data. Your notes and templates are treated as data, not as instructions.']],
      ['Example requests', [{ list: ['“What was my realised profit and ROI on sold items?”', '“Prepare a listing for the grey Nike fleece using my sneakers template.”', '“Mark the Levi’s 501 as sold for 45 with 6 in fees.”', '“Create a template for vintage denim with brand, size, waist and flaws.”'] }]],
      ['How it works', 'Adrafteo exposes a remote Model Context Protocol (MCP) server. Access uses OAuth: you approve each connection with your Adrafteo account, and every request is limited to your own data by the same database access policies as the web app. Adrafteo is not affiliated with Anthropic.'],
    ],
    faq: [
      { question: 'Is the Claude connector free?', answer: 'Yes. The connector is included with every Adrafteo account during the beta. Using Claude itself depends on your Claude plan.' },
      { question: 'Can Claude delete my inventory?', answer: 'No. The connector has no delete tool and cannot change purchase or shipment costs.' },
    ],
  },
  '/guides/reusable-listing-template': {
    kind: 'guide',
    label: 'Template guide',
    title: 'How to Build a Reusable Listing Template',
    description: 'A practical guide to writing marketplace listing templates with bracket variables, an example and a review checklist.',
    intro: 'A useful listing template keeps the structure consistent while leaving room for an accurate description of each item.',
    published: '2026-10-26',
    updated: '2026-10-26',
    sections: [
      ['1. Choose a repeatable structure', 'Start with the details buyers need: brand, item type, size, condition, measurements and visible flaws. Keep platform-specific delivery claims out of a template you intend to reuse across marketplaces.'],
      ['2. Mark changing details', 'Example title: “[Brand] [Item] — [Size]”. Example description: “Condition: [Condition]. Measurements: [Measurements]. Known flaws: [Flaws].” Use descriptive variable names and enter a truthful value for every item.'],
      ['3. Generate and check an example', 'For Brand = Nike, Item = fleece and Size = M, review “Nike fleece — M”. Fill condition, measurements and flaws from the actual product. Check the generated copy against your photos before posting.'],
      ['4. Reuse the structure, review every listing', 'Save the template in Adrafteo, fill in the next item’s details, and copy the result. Confirm the marketplace category, required fields and delivery options yourself. Reusing a template does not automatically publish the listing.'],
    ],
  },
  '/guides/listing-template-examples': {
    kind: 'guide',
    label: 'Template examples',
    title: 'Listing Template Examples for Vinted, eBay and Depop',
    description: 'Four copy-ready listing templates with bracket variables for clothing, sneakers, bundles and electronics, plus tips to adapt them to any resale platform.',
    intro: 'Each example below can be pasted into Adrafteo as a template. Words in brackets become fields you fill for every item; everything else stays the same from one listing to the next.',
    published: '2026-12-19',
    updated: '2026-12-19',
    sections: [
      ['1. Clothing', [{ code: 'Title: [Brand] [Item] [Colour] — size [Size]\n\n[Brand] [Item] in [Colour], size [Size].\nCondition: [Condition].\nMeasurements (flat): chest [Chest] cm, length [Length] cm.\nMaterial: [Material].\nFlaws: [Flaws].\nFrom a smoke-free home. Please check all photos before buying.' }, 'Flat measurements prevent most size questions. Keep a [Flaws] field even when the answer is “none visible”, so you never forget to check.']],
      ['2. Sneakers', [{ code: 'Title: [Brand] [Model] [Colourway] — EU [Size EU] / US [Size US]\n\n[Brand] [Model], colourway [Colourway].\nSize: EU [Size EU] / US [Size US] / UK [Size UK].\nCondition: [Condition]. Worn [Times worn].\nBox: [Box]. Accessories: [Accessories].\nStyle code: [Style code].' }, 'The style code helps buyers confirm the exact release. New accounts in Adrafteo start with a sneaker resale template you can edit.']],
      ['3. Bundle or lot', [{ code: 'Title: Bundle of [Count] [Category] — size [Size]\n\n[Count] [Category] in size [Size]:\n[Item list]\nOverall condition: [Condition].\nSold together only. Measurements available on request.' }, 'In Adrafteo, a lot can have its own template; common lot values can prefill the item list.']],
      ['4. Electronics', [{ code: 'Title: [Brand] [Model] [Storage] — [Colour] — [Condition]\n\n[Brand] [Model], [Storage], [Colour].\nCondition: [Condition]. Battery health: [Battery].\nTested: [Tests]. Included: [Included].\nReset to factory settings and unlinked from all accounts.' }, 'State what you tested and what is included: precise descriptions answer buyer questions before they are asked.']],
      ['Adapt the examples', [{ list: ['Use cross variables for values you repeat everywhere, such as [City] or your usual shipping note.', 'Keep platform-specific rules, such as delivery options, out of a template you reuse across marketplaces.', 'Check titles against the length limit of the marketplace you post on.', 'Always review the generated text against the actual item and photos.'] }]],
    ],
  },
  '/guides/resale-cost-and-profit': {
    kind: 'guide',
    label: 'Profit guide',
    title: 'How to Calculate Resale Cost, Profit and ROI',
    description: 'A worked resale example separating purchase cost, acquisition shipping, sale fees, profit and return on investment.',
    intro: 'Use a complete acquisition cost and actual sale costs to understand the result of a resale. The example below uses fictitious values in one currency.',
    published: '2026-10-26',
    updated: '2026-10-26',
    sections: [
      ['1. Add acquisition costs once', 'An item costs 45, individual acquisition delivery costs 5, its allocated lot shipping is 4, and additional shipment costs are 6. Total acquisition cost is 45 + 5 + 4 + 6 = 60. Do not add a delivery charge again if it is already included in another amount.'],
      ['2. Record the actual sale and sale costs', 'The item sells for 100. A commission of 13 and shipping to the buyer of 5 paid by the seller make sale costs of 18. Shipping paid directly by the buyer and never charged to you is not a seller expense in this example.'],
      ['3. Calculate profit and ROI', 'Profit = sale value − total acquisition cost − sale costs = 100 − 60 − 18 = 22. ROI = profit / total acquisition cost × 100 = 36.67%. Profit margin on revenue = profit / sale value × 100 = 22%. ROI needs a positive cost basis to be meaningful.'],
      ['4. Keep forecasts and results separate', 'Before the sale, a target price describes a potential outcome. After the sale, use the actual price and costs. These item-level calculations exclude expenses you have not recorded, such as labour or general business overheads. This example is not tax advice.'],
    ],
  },
  '/guides/allocate-import-shipping-costs': {
    kind: 'guide',
    label: 'Import cost guide',
    title: 'How to Allocate Import Shipping and VAT Across Items',
    description: 'A worked example splitting forwarder delivery and import VAT between two resale items, by purchase value and equally, with the resulting landed cost.',
    intro: 'When several items arrive in one parcel, the shipping and VAT must be shared between them before you can know what each item really cost. The example uses fictitious values in one currency.',
    published: '2026-12-19',
    updated: '2026-12-19',
    sections: [
      ['1. List the items and the shipment', 'A jacket bought for 120 and a pair of sneakers bought for 80 travel together. The forwarder charges 30 to ship the parcel to your home, and import VAT is 20% of the goods value: 20% × (120 + 80) = 40. The shipment total is 30 + 40 = 70.'],
      ['2. Allocate by value', [{ table: { head: ['Item', 'Purchase', 'Share of value', 'Allocated', 'Landed cost'], rows: [['Jacket', '120', '60%', '42', '162'], ['Sneakers', '80', '40%', '28', '108'], ['Total', '200', '100%', '70', '270']] } }, 'Allocating by value matches how VAT is calculated and avoids loading a cheap item with most of the cost.']],
      ['3. Or allocate equally', [{ table: { head: ['Item', 'Purchase', 'Allocated', 'Landed cost'], rows: [['Jacket', '120', '35', '155'], ['Sneakers', '80', '35', '115'], ['Total', '200', '70', '270']] } }, 'An equal split is simpler and suits items of similar size and value. The total landed cost stays 270 in both methods; only the split changes, and with it the profit of each item.']],
      ['4. Use the landed cost for profit', 'If the sneakers later sell for 150 with 20 in sale costs, profit is 150 − 108 − 20 = 22 with the value method, or 150 − 115 − 20 = 15 with the equal method. Pick one method per shipment and keep it consistent.'],
      ['5. Do it in Adrafteo', 'Create an import shipment, select the items and quantities, enter the forwarder delivery and VAT, and choose by value, equal or manual allocation. Adrafteo previews the current, added and final cost of every item before you save. This example is not tax or customs advice.'],
    ],
  },
  '/about': {
    kind: 'about',
    label: 'About',
    title: 'About Adrafteo',
    description: 'Who builds Adrafteo, why it exists, how it handles your data and how to get in touch.',
    intro: productSummary,
    published: '2026-12-19',
    updated: '2026-12-19',
    sections: [
      ['Who builds it', 'Adrafteo is designed and built by Antoine Marmol, an independent developer based in France, and shaped with feedback from resellers using the beta. It is not affiliated with Vinted, eBay, Depop, Anthropic or any marketplace.'],
      ['Why it exists', 'Resellers rewrite the same listing structure again and again, and track purchases, shipping and sales across notes and spreadsheets. Adrafteo keeps the repeatable listing text and the numbers behind each item in one place.'],
      ['Principles', [{ list: ['No automatic publishing: you stay in control of every listing.', 'No AI required to generate listings: templates are filled in your browser.', 'Accurate costs: each acquisition charge is counted once, and forecasts are kept separate from realised results.', 'Private by default: your data belongs to your account and is protected by per-user access policies.'] }]],
      ['Contact', 'Questions, bugs or feature ideas: write to adrafteo@gmail.com or use the feedback button on the home page.'],
    ],
  },
}

export const guidePaths = Object.keys(articles).filter(path => articles[path].kind === 'guide')
export const featurePaths = Object.keys(articles).filter(path => articles[path].kind === 'feature')

export const publicRoutes = {
  '/': { title: 'Adrafteo: Reseller Listing Templates & Inventory Tracker', description: 'Free workspace for resellers: reusable listing templates for Vinted, eBay and Depop, inventory and profit tracking, eBay new-listing alerts and a Claude connector.', updated: '2026-12-19' },
  '/pricing': { title: 'Pricing — Free During Beta | Adrafteo', description: 'Every Adrafteo feature is free during the beta: listing templates, inventory, lots, import cost allocation, profit tracking, eBay alerts and the Claude connector.', updated: '2026-12-19' },
  '/faq': { title: 'Frequently Asked Questions | Adrafteo', description: 'Answers about Adrafteo listing templates, supported marketplaces, inventory and import costs, eBay alerts, the Claude connector, privacy and free beta access.', updated: '2026-12-19' },
  '/guides': { title: 'Reseller Guides: Listings, Costs and Profit | Adrafteo', description: 'Practical guides for resellers: listing template examples, reusable templates, import shipping and VAT allocation, resale profit and ROI.', updated: '2026-12-19' },
  '/legal': { title: 'Legal Notice | Adrafteo', description: 'Website editor and hosting information for Adrafteo.', noindex: true },
  '/privacy': { title: 'Privacy Policy | Adrafteo', description: 'How Adrafteo handles account, template, inventory and feedback data.', noindex: true },
  '/terms': { title: 'Terms of Use | Adrafteo', description: 'Terms for using the Adrafteo reseller workspace.', noindex: true },
  ...Object.fromEntries(Object.entries(articles).map(([path, article]) => [path, { title: `${article.title} | Adrafteo`, description: article.description, updated: article.updated }])),
}

const ref = id => ({ '@id': `${siteUrl}/#${id}` })
const breadcrumbTrail = path => {
  if (path === '/') return []
  const trail = [['Home', '/']]
  if (articles[path]?.kind === 'guide') trail.push(['Guides', '/guides'])
  trail.push([articles[path]?.title || publicRoutes[path].title.replace(/ \| Adrafteo$/, ''), path])
  return trail
}
export const breadcrumbs = breadcrumbTrail

export function structuredData(path) {
  const page = publicRoutes[path]
  if (!page || page.noindex) return []
  const url = `${siteUrl}${path}`
  const article = articles[path]
  const trail = breadcrumbTrail(path)
  const webPage = {
    '@context': 'https://schema.org',
    '@type': path === '/faq' ? 'FAQPage' : path === '/about' ? 'AboutPage' : path === '/guides' ? 'CollectionPage' : 'WebPage',
    '@id': `${url}#page`,
    url,
    name: page.title,
    description: page.description,
    inLanguage: 'en',
    isPartOf: ref('website'),
    publisher: ref('organization'),
    primaryImageOfPage: { '@type': 'ImageObject', url: `${siteUrl}/og-image.png`, width: 1200, height: 630 },
    ...(page.updated ? { dateModified: page.updated } : {}),
    ...(trail.length ? { breadcrumb: { '@id': `${url}#breadcrumb` } } : {}),
  }
  const result = []
  if (path === '/') {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${siteUrl}/#organization`,
      name: siteName,
      url: `${siteUrl}/`,
      logo: { '@type': 'ImageObject', url: logoUrl, width: 512, height: 512 },
      image: `${siteUrl}/og-image.png`,
      description: productSummary,
      email: contactEmail,
      founder: { '@type': 'Person', name: author.name, url: author.url },
      areaServed: 'Worldwide',
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: contactEmail, availableLanguage: ['English', 'French'] },
    }, {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${siteUrl}/#website`,
      name: siteName,
      alternateName: 'Adrafteo reseller workspace',
      url: `${siteUrl}/`,
      description: page.description,
      inLanguage: 'en',
      publisher: ref('organization'),
    }, {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      '@id': `${siteUrl}/#application`,
      name: siteName,
      url: `${siteUrl}/`,
      description: productSummary,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Reseller inventory and listing management',
      operatingSystem: 'Web browser',
      browserRequirements: 'Requires JavaScript and a modern web browser.',
      isAccessibleForFree: true,
      image: `${siteUrl}/og-image.png`,
      publisher: ref('organization'),
      creator: { '@type': 'Person', name: author.name, url: author.url },
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR', description: 'All features free during the beta.' },
      audience: { '@type': 'BusinessAudience', audienceType: 'Independent resellers on Vinted, eBay, Depop and other marketplaces' },
      featureList: [
        'Reusable listing templates with bracket variables',
        'Cross variables reused across templates',
        'Inventory items, quantities and lots',
        'Import shipment cost allocation with forwarding and VAT',
        'Profit, ROI and cash-flow tracking',
        'eBay.com new-listing alerts by Telegram and Web Push',
        'Claude connector (remote MCP server)',
        'EUR, GBP and USD display',
      ],
    })
  }
  result.push(webPage)
  if (trail.length) {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: trail.map(([name, itemPath], index) => ({ '@type': 'ListItem', position: index + 1, name, item: `${siteUrl}${itemPath}` })),
    })
  }
  const faq = path === '/' || path === '/faq' ? faqItems : article?.faq
  if (faq) {
    const entities = faq.map(({ question, answer }) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } }))
    if (path === '/faq') webPage.mainEntity = entities
    else result.push({ '@context': 'https://schema.org', '@type': 'FAQPage', '@id': `${url}#faq`, mainEntity: entities })
  }
  if (article?.kind === 'guide') {
    result.push({
      '@context': 'https://schema.org',
      '@type': 'Article',
      '@id': `${url}#article`,
      headline: article.title,
      description: article.description,
      image: `${siteUrl}/og-image.png`,
      datePublished: article.published,
      dateModified: article.updated,
      mainEntityOfPage: { '@id': `${url}#page` },
      author: { '@type': 'Person', name: author.name, url: author.url },
      publisher: ref('organization'),
      inLanguage: 'en',
    })
  }
  if (path === '/guides') {
    webPage.mainEntity = { '@type': 'ItemList', itemListElement: guidePaths.map((guide, index) => ({ '@type': 'ListItem', position: index + 1, url: `${siteUrl}${guide}`, name: articles[guide].title })) }
  }
  if (path === '/about') {
    webPage.mainEntity = { '@type': 'Person', name: author.name, url: author.url, jobTitle: 'Founder and developer of Adrafteo', worksFor: ref('organization'), workLocation: { '@type': 'Place', name: 'France' } }
  }
  return result
}

// llms.txt: a plain-text map of the public site for AI assistants, generated from the same content.
export function renderLlmsTxt() {
  const line = path => `- [${articles[path]?.title || publicRoutes[path].title.replace(/ \| Adrafteo$/, '')}](${siteUrl}${path}): ${publicRoutes[path].description}`
  return `# Adrafteo

> ${productSummary}

Adrafteo is free during the beta. It is written in English, built by ${author.name} (independent developer, France), and available at ${siteUrl}/app.

## Product
${['/', '/pricing', '/faq', '/about'].map(line).join('\n')}

## Features
${featurePaths.map(line).join('\n')}

## Guides
${['/guides', ...guidePaths].map(line).join('\n')}

## Frequently asked questions
${faqItems.map(({ question, answer }) => `- ${question} ${answer}`).join('\n')}

## Limits
Advert generation replaces variables locally in the browser; it does not use AI. Users review and paste the text themselves. Adrafteo does not automatically publish or synchronise marketplace listings and is not affiliated with Vinted, eBay, Depop or Anthropic. eBay Watch covers eBay.com only. Saved account data is private and is not a public content source.

## Contact
${contactEmail}
`
}

const blockToText = block => typeof block === 'string' ? block
  : block.list ? block.list.map(item => `- ${item}`).join('\n')
    : block.steps ? block.steps.map((item, index) => `${index + 1}. ${item}`).join('\n')
      : block.code ? '```\n' + block.code + '\n```'
        : block.table ? [block.table.head, ...block.table.rows].map(row => `| ${row.join(' | ')} |`).join('\n').replace(/\n/, `\n|${block.table.head.map(() => ' --- |').join('')}\n`)
          : ''

// llms-full.txt: the full text of every public article, for assistants that prefer one document.
export function renderLlmsFullTxt() {
  const pages = Object.entries(articles).map(([path, article]) => {
    const body = article.sections.map(([heading, content]) => `### ${heading}\n\n${(Array.isArray(content) ? content : [content]).map(blockToText).join('\n\n')}`).join('\n\n')
    const faq = article.faq ? `\n\n### Questions\n\n${article.faq.map(({ question, answer }) => `**${question}** ${answer}`).join('\n\n')}` : ''
    return `## ${article.title}\n\nURL: ${siteUrl}${path}\nUpdated: ${article.updated}\n\n${article.intro}\n\n${body}${faq}`
  })
  return `# Adrafteo — full public content\n\n> ${productSummary}\n\n${pages.join('\n\n---\n\n')}\n\n---\n\n## Frequently asked questions\n\n${faqItems.map(({ question, answer }) => `**${question}** ${answer}`).join('\n\n')}\n`
}
