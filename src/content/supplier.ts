/**
 * Copy for the supplier partnership page: English (/supplier-partnership)
 * and Simplified Chinese (/zh-cn/supplier-partnership). Lives here, not in
 * messages/*.json, because Chinese is not a site locale.
 *
 * Only verified facts (config/business.ts). What we would like to import is
 * worded as interest, never as a commitment, volume or timescale.
 * The Chinese text still needs a review by a native speaker.
 */
import type { SupplierErrorCode, SupplierField, SupplierType } from "@/lib/forms/supplier";

export type SupplierLocale = "en" | "zh-cn";

/** Part groups we would like offers for, tied to live catalogue categories. */
export interface SupplierCategory {
  /** Category slugs in the catalogue, preferred link target first. */
  slugs: readonly string[];
  en: string;
  zh: string;
}

export const SUPPLIER_CATEGORIES: readonly SupplierCategory[] = [
  { slugs: ["hooks-loopers", "looper"], en: "Rotary hooks and loopers", zh: "旋梭、弯针" },
  { slugs: ["needle-plates", "feed-dogs", "gauge-set"], en: "Needle plates, feed dogs and gauge sets", zh: "针板、送布牙、针位组件" },
  { slugs: ["presser-feet"], en: "Presser feet", zh: "压脚" },
  { slugs: ["knives-trimmer-blades", "knife"], en: "Knives and trimmer blades", zh: "切刀、剪线刀片" },
  { slugs: ["needles", "bobbins-bobbin-cases"], en: "Needles, bobbins and bobbin cases", zh: "机针、梭芯、梭壳" },
  { slugs: ["timing-belt", "belts-pulleys", "rollar"], en: "Timing belts, pulleys and rollers", zh: "同步带、皮带轮、滚轮" },
  { slugs: ["connecting-rod", "gears-shafts"], en: "Connecting rods, gears and shafts", zh: "连杆、齿轮、轴类" },
  { slugs: ["guide-guder-thread-guide-link", "tension-springs"], en: "Thread guides, tension parts and springs", zh: "过线件、夹线器、弹簧" },
  { slugs: ["putty-screw-oil-seal-o-ring-washer", "oil-seal", "screws-small-parts"], en: "Screws, oil seals, O-rings and washers", zh: "螺丝、油封、O形圈、垫圈" },
  { slugs: ["all-item-folder", "attachments-folders"], en: "Folders and attachments", zh: "拉筒及缝纫附件" },
  { slugs: ["thread-trimmer-device-ut", "thread-trimmer-units"], en: "Thread trimmer devices", zh: "自动剪线装置" },
  { slugs: ["electrical-electronics", "servo-motors", "control-boxes-pcbs", "led-machine-lights"], en: "Servo motors, control boxes, circuit boards and LED machine lights", zh: "伺服电机、电控箱、电路板、LED机头灯" },
];

export interface SupplierCopy {
  meta: { title: string; description: string; ogLocale: string };
  home: string;
  crumb: string;
  eyebrow: string;
  h1: string;
  lead: string[];
  otherLanguage: { label: string; href: string; hrefLang: string; lang: string };
  toForm: string;
  about: {
    title: string;
    paragraphs: string[];
    facts: { type: string; typeValue: string; experience: string; experienceValue: string; licence: string; authority: string; bin: string; sales: string; office: string };
  };
  categories: { title: string; lead: string; note: string };
  interests: { title: string; lead: string; items: { title: string; body: string }[] };
  send: { title: string; lead: string; items: { title: string; body: string }[] };
  review: { title: string; steps: string[]; note: string };
  contact: { title: string; lead: string; email: string; mobile: string; landline: string; hours: string; hoursValue: string };
  form: {
    title: string;
    lead: string;
    optional: string;
    choose: string;
    labels: Record<SupplierField, string>;
    hints: Partial<Record<SupplierField, string>>;
    types: Record<SupplierType, string>;
    submit: string;
    sending: string;
    privacy: string;
    /** Shown above the form when fields need fixing. */
    fixFields: string;
    errors: Record<SupplierErrorCode, string>;
    emailInstead: string;
  };
  thanks: { title: string; body: string; reference: string; failedTitle: string; back: string; catalogue: string; another: string };
  layout: { skip: string; tagline: string; english: string; catalogue: string; aboutUs: string; contactUs: string; footerNav: string };
}

const en: SupplierCopy = {
  meta: {
    title: "Sewing Machine Parts Importer in Bangladesh",
    description:
      "Rakib Enterprise in Dhaka imports and supplies industrial sewing machine spare parts. Manufacturers and exporters: send your catalogue, price list and MOQ.",
    ogLocale: "en_BD",
  },
  home: "Home",
  crumb: "Supplier partnership",
  eyebrow: "For manufacturers and exporters",
  h1: "Become a supplier partner",
  lead: [
    "Rakib Enterprise is an industrial sewing machine parts importer in Bangladesh. We import and supply spare parts and devices for garment factories, mechanics and resellers.",
    "If you make or export these parts, send us your catalogue. This page is for companies that want to sell to us.",
  ],
  otherLanguage: { label: "中文版", href: "/zh-cn/supplier-partnership", hrefLang: "zh-Hans", lang: "zh-CN" },
  toForm: "Send your company details",
  about: {
    title: "Who we are",
    paragraphs: [
      "We are a parts house in Mirpur-1, Dhaka, with more than 35 years in the garment machine parts trade. We deal in spare parts and devices only, not complete sewing machines.",
      "Our catalogue is organised by part number, machine brand and machine model, so parts with clear cross-references are the easiest for us to assess.",
    ],
    facts: {
      type: "Business",
      typeValue: "Importer and supplier",
      experience: "Experience",
      experienceValue: "35+ years in the trade",
      licence: "Trade licence",
      authority: "Dhaka North City Corporation",
      bin: "VAT registration (BIN)",
      sales: "Sales centre",
      office: "Corporate office",
    },
  },
  categories: {
    title: "Parts we want to hear about",
    lead: "These groups come from our own catalogue. Links open the matching category.",
    note: "Do you make something else for industrial sewing machines? Tell us in the form.",
  },
  interests: {
    title: "What we are interested in",
    lead: "These are topics we are open to discussing. Nothing here is a purchase commitment.",
    items: [
      { title: "Direct import", body: "Buying spare parts and devices from the factory or its export company." },
      { title: "Distribution in Bangladesh", body: "If you are looking for a sewing machine spare parts distributor in Bangladesh, tell us which products and what terms you have in mind." },
      { title: "Hard-to-find parts", body: "Parts for older or less common machine models, identified by part number." },
    ],
  },
  send: {
    title: "What to send us",
    lead: "Send what you have. An incomplete list is fine for a first contact.",
    items: [
      { title: "Catalogue", body: "Product photos with your item codes. PDF or Excel is easiest." },
      { title: "Price list", body: "Which currency and trade terms (FOB, CIF or other) do your prices use?" },
      { title: "MOQ", body: "What is the minimum quantity per item, and can one order mix items?" },
      { title: "OEM number cross-reference", body: "Which OEM part numbers and machine models does each item match?" },
      { title: "Grade", body: "Is each item genuine or compatible? Please state it line by line." },
      { title: "Samples", body: "Do you provide samples, and who pays for the samples and the courier?" },
    ],
  },
  review: {
    title: "How we review inquiries",
    steps: [
      "Your inquiry goes to our own staff, separately from customer orders.",
      "We compare your products and part numbers with what our catalogue covers.",
      "If there is a match, we contact you using the details you gave us to ask about prices, samples and terms.",
    ],
    note: "We do not promise a reply time, and sending an inquiry does not create an agreement for either side.",
  },
  contact: {
    title: "Contact us directly",
    lead: "If the form does not work for you, email your catalogue instead.",
    email: "Email",
    mobile: "Mobile / WhatsApp",
    landline: "Landline",
    hours: "Office hours (Bangladesh, UTC+6)",
    hoursValue: "Saturday to Thursday, 10:00–20:00. Closed on Friday.",
  },
  form: {
    title: "Supplier inquiry",
    lead: "For companies offering to supply us. To buy parts from us, request a quote instead.",
    optional: "Optional",
    choose: "Choose one",
    labels: {
      company_name: "Company name",
      contact_name: "Contact person",
      country: "Country or region",
      supplier_type: "Company type",
      email: "Email",
      phone: "Phone",
      wechat_id: "Your WeChat ID",
      company_website: "Company website",
      product_categories: "Products you supply",
      message: "Message",
      attachments: "Catalogue or price list",
    },
    hints: {
      phone: "Include the country code, for example +86.",
      product_categories: "For example: rotary hooks, needle plates, timing belts.",
      message: "MOQ, trade terms, sample policy, machine brands covered.",
      attachments: "Up to 5 files, 10 MB each: PDF, Excel, CSV, JPG, PNG or WebP.",
    },
    types: { manufacturer: "Manufacturer", trading: "Trading company", exporter: "Exporter", other: "Other" },
    submit: "Send inquiry",
    sending: "Sending…",
    privacy: "We use these details only to assess and answer your inquiry. Attachments are not public.",
    fixFields: "Please check the marked fields. Nothing has been sent yet.",
    errors: {
      required: "Please fill in this field.",
      email_invalid: "Enter a valid email address.",
      phone_invalid: "Enter a valid phone number.",
      website_invalid: "Enter a valid website address.",
      too_long: "This text is too long.",
      invalid: "Please check this field.",
      file_type: "This file type is not accepted. Use PDF, Excel, CSV, JPG, PNG or WebP.",
      file_size: "Each file can be up to 10 MB.",
      file_empty: "One of the files is empty.",
      file_count: "Attach at most 5 files.",
      file_rejected: "A file could not be accepted. Its content may not match its file type.",
      validation: "Some details are missing or not valid. Nothing was sent. Go back, check the form and try again.",
      too_large: "The upload is too large. Attach at most 5 files of up to 10 MB each.",
      throttled: "Too many inquiries were sent from your network. Please try again later or email us.",
      unavailable: "Our server could not be reached, so your inquiry was not sent. Please try again or email us.",
      failed: "Your inquiry was not sent. Please try again or email us.",
    },
    emailInstead: "Prefer email? Write to",
  },
  thanks: {
    title: "Inquiry received",
    body: "Thank you. Your details have reached our staff. If your products match what we are looking for, we will contact you using the details you gave us.",
    reference: "Reference",
    failedTitle: "Inquiry not sent",
    back: "Back to the form",
    catalogue: "View our parts catalogue",
    another: "Send another inquiry",
  },
  layout: {
    skip: "Skip to content",
    tagline: "Importer and supplier of industrial sewing machine parts, Dhaka",
    english: "English site",
    catalogue: "Parts catalogue",
    aboutUs: "About us",
    contactUs: "Contact",
    footerNav: "Site links",
  },
};

const zh: SupplierCopy = {
  meta: {
    title: "供应商合作：孟加拉国工业缝纫机配件进口商",
    description:
      "Rakib Enterprise 位于孟加拉国达卡，从事工业缝纫机零配件的进口与供应，从业超过35年。欢迎缝纫机配件生产厂家和出口商发送产品目录、报价单、起订量及OEM零件号对照表，洽谈合作。",
    ogLocale: "zh_CN",
  },
  home: "首页",
  crumb: "供应商合作",
  eyebrow: "面向生产厂家与出口商",
  h1: "诚邀缝纫机配件供应商合作",
  lead: [
    "Rakib Enterprise 是孟加拉国工业缝纫机配件进口商，位于首都达卡，向服装厂、维修技师和经销商供应缝纫机零配件及相关装置。",
    "如果贵公司生产或出口此类产品，欢迎将产品目录发送给我们。本页面仅面向有意向我们供货的企业。",
  ],
  otherLanguage: { label: "English", href: "/supplier-partnership", hrefLang: "en", lang: "en" },
  toForm: "提交供应商信息",
  about: {
    title: "公司简介",
    paragraphs: [
      "我们位于达卡市 Mirpur-1，在孟加拉国服装机械配件行业从业超过35年。我们只经营零配件和相关装置，不经营缝纫机整机。",
      "我们的产品目录按零件号、机器品牌和机型编排。如能提供清晰的零件号对照，我们更容易评估贵公司的产品。",
    ],
    facts: {
      type: "业务性质",
      typeValue: "进口商、供应商",
      experience: "行业经验",
      experienceValue: "35年以上",
      licence: "营业执照（Trade Licence）",
      authority: "达卡北城市政公司",
      bin: "增值税登记号（BIN）",
      sales: "销售中心",
      office: "公司办公室",
    },
  },
  categories: {
    title: "我们关注的产品类别",
    lead: "以下类别来自我们现有的产品目录，点击链接可查看对应的英文页面。",
    note: "如果贵公司生产其他工业缝纫机配件，也欢迎在表单中说明。",
  },
  interests: {
    title: "合作意向",
    lead: "以下是我们愿意洽谈的方向，不构成任何采购承诺。",
    items: [
      { title: "直接进口", body: "直接向生产厂家或其出口公司采购零配件及相关装置。" },
      { title: "孟加拉国市场经销", body: "如果贵公司正在寻找孟加拉国缝纫机零配件经销商，请告诉我们涉及的产品和您设想的合作条件。" },
      { title: "难以采购的配件", body: "老机型或少见机型的配件，可按零件号逐项核对。" },
    ],
  },
  send: {
    title: "请提供以下资料",
    lead: "有什么资料就先发什么，初次联系时资料不齐全也没有关系。",
    items: [
      { title: "产品目录", body: "附产品图片和贵公司货号，PDF 或 Excel 格式最方便。" },
      { title: "报价单", body: "报价使用哪种货币？采用哪种贸易条款（FOB、CIF 或其他）？" },
      { title: "起订量（MOQ）", body: "每个品种的最低起订量是多少？一张订单能否混装多个品种？" },
      { title: "OEM零件号对照", body: "每个产品对应哪些原厂零件号和机型？" },
      { title: "产品等级", body: "每个产品是原厂件还是兼容件？请逐项注明。" },
      { title: "样品政策", body: "能否提供样品？样品费和快递费由哪一方承担？" },
    ],
  },
  review: {
    title: "我们如何处理供应商信息",
    steps: [
      "您提交的信息由我们的工作人员查看，与客户订单分开处理。",
      "我们会将贵公司的产品和零件号与我们的产品目录进行比对。",
      "如果产品合适，我们会通过您留下的联系方式，进一步了解价格、样品和合作条件。",
    ],
    note: "我们无法承诺具体的回复时间。提交信息不代表双方达成任何协议。",
  },
  contact: {
    title: "直接联系我们",
    lead: "如果表单无法正常使用，请直接将产品目录发送到我们的邮箱。",
    email: "电子邮箱",
    mobile: "手机 / WhatsApp",
    landline: "固定电话",
    hours: "营业时间（孟加拉国时间，UTC+6）",
    hoursValue: "周六至周四 10:00–20:00，周五休息。",
  },
  form: {
    title: "供应商信息表",
    lead: "可用中文或英文填写。如方便，请附上英文产品名称和零件号，便于我们核对。",
    optional: "选填",
    choose: "请选择",
    labels: {
      company_name: "公司名称",
      contact_name: "联系人",
      country: "国家或地区",
      supplier_type: "企业类型",
      email: "电子邮箱",
      phone: "电话",
      wechat_id: "您的微信号",
      company_website: "公司网址",
      product_categories: "供应的产品",
      message: "补充说明",
      attachments: "产品目录或报价单",
    },
    hints: {
      phone: "请包含国家代码，例如 +86。",
      product_categories: "例如：旋梭、针板、同步带。",
      message: "起订量、贸易条款、样品政策、适用的机器品牌等。",
      attachments: "最多5个文件，每个不超过10 MB。支持 PDF、Excel、CSV、JPG、PNG、WebP。",
    },
    types: { manufacturer: "生产厂家", trading: "贸易公司", exporter: "出口商", other: "其他" },
    submit: "提交",
    sending: "正在提交…",
    privacy: "您的信息仅用于评估和回复本次合作意向，附件不会公开。",
    fixFields: "请检查标出的栏目，信息尚未提交。",
    errors: {
      required: "请填写此项。",
      email_invalid: "请输入有效的电子邮箱。",
      phone_invalid: "请输入有效的电话号码。",
      website_invalid: "请输入有效的网址。",
      too_long: "内容过长，请缩短。",
      invalid: "请检查此项。",
      file_type: "不支持该文件类型，请使用 PDF、Excel、CSV、JPG、PNG 或 WebP。",
      file_size: "每个文件不能超过10 MB。",
      file_empty: "其中一个文件是空文件。",
      file_count: "最多可上传5个文件。",
      file_rejected: "文件未被接受，文件内容可能与文件类型不符。",
      validation: "部分信息缺失或无效，信息未提交。请返回检查表单后重试。",
      too_large: "上传内容过大。最多5个文件，每个不超过10 MB。",
      throttled: "您所在网络的提交次数过多，请稍后再试，或直接发送邮件。",
      unavailable: "无法连接服务器，信息未提交。请重试或直接发送邮件。",
      failed: "信息未提交成功。请重试或直接发送邮件。",
    },
    emailInstead: "也可以直接发送邮件至",
  },
  thanks: {
    title: "信息已收到",
    body: "感谢您的来信，我们的工作人员已收到您的信息。如果产品符合我们的需求，我们会通过您留下的联系方式与您联系。",
    reference: "编号",
    failedTitle: "信息未提交",
    back: "返回表单",
    catalogue: "查看产品目录（英文）",
    another: "再次提交",
  },
  layout: {
    skip: "跳到正文",
    tagline: "工业缝纫机配件进口与供应 · 孟加拉国达卡",
    english: "English",
    catalogue: "产品目录（英文）",
    aboutUs: "关于我们（英文）",
    contactUs: "联系方式（英文）",
    footerNav: "网站链接",
  },
};

export const SUPPLIER_COPY: Record<SupplierLocale, SupplierCopy> = { en, "zh-cn": zh };
