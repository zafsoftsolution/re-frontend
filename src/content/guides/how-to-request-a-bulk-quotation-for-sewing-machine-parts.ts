import type { Guide } from "./types";

const guide: Guide = {
  slug: "how-to-request-a-bulk-quotation-for-sewing-machine-parts",
  published: "2026-12-27",
  updated: "2026-12-27",
  tag: "BULK QUOTE",
  en: {
    title: "How to request a bulk quotation for sewing machine parts",
    description:
      "How to prepare a parts list in Excel, what each line needs, and how to send a bulk quote request to Rakib Enterprise — with files, photos, company name and BIN.",
    blocks: [
      {
        t: "p",
        text: "We don't publish prices: every order starts with a quotation. For one part, a WhatsApp message is enough. For a longer list, a few minutes spent on the list itself saves a round of questions. This is how to prepare it, and what our [quote request form](/rfq) accepts.",
      },
      { t: "h2", id: "list", text: "1. Prepare the list" },
      {
        t: "p",
        text: "One line per part. Any Excel layout works, as long as it has these columns:",
      },
      {
        t: "table",
        head: ["Column", "What to write", "Example"],
        rows: [
          ["**Part number**", "The full number, with its last block", "`B1109-552-H00`"],
          ["**Description**", "The name you use for the part", "Bobbin case"],
          ["**Machine model**", "Brand and full model from the machine's plate", "Juki `DDL-8700`"],
          ["**Quantity**", "A number, with the unit if it isn't pieces", "20"],
          ["**Grade**", "Genuine only, compatible, or quote both", "Genuine only"],
          ["**Note**", "Size, urgency, or a photo's file name", "Urgent"],
        ],
        caption: "The examples show the format only; they are not a matched set of part and machine.",
      },
      {
        t: "ul",
        items: [
          "**Set the part-number column to Text in Excel** before you type. Otherwise Excel can drop leading zeros or turn a number such as `10-12` into a date.",
          "**No part number?** Write a description and the machine model, and attach a photo. Our guide to [finding and reading part numbers](/guides/how-to-read-a-sewing-machine-part-number) shows where to look first.",
          "**Needles and belts** need their size as well: see [needle systems and sizes](/guides/industrial-needle-systems-and-sizes) and [identifying a timing belt](/guides/how-to-identify-a-timing-belt).",
        ],
      },
      { t: "h2", id: "send", text: "2. Send it — three ways" },
      {
        t: "ul",
        items: [
          "**Upload the file.** Attach up to 5 files of 10 MB each to the [quote request](/rfq): Excel, CSV, PDF, or JPG, PNG and WEBP photos. You don't have to retype the list.",
          "**Build the list on the site.** [Search](/search) for each part and tap “Add to quote”. You can set the quantity and add a note to every line, such as “genuine only”.",
          "**Type the lines into the form**: part number, description, quantity and model number.",
        ],
      },
      {
        t: "p",
        text: "You can combine all three in one request. A request can hold up to 200 lines; if you have more, attach the list as a file.",
      },
      { t: "h2", id: "details", text: "3. Add your details" },
      {
        t: "ul",
        items: [
          "**Phone number** — the only contact detail that is required. No account or login is needed.",
          "**Company name and BIN** — add these if you need a formal quotation or a VAT invoice.",
          "**Delivery area** — choose it from the list or type your district, so delivery can be included in the quotation. See [delivery and payment](/delivery).",
          "**How we should reply** — WhatsApp, phone call or email.",
          "**Notes** — urgency, delivery address, or anything that applies to the whole list.",
        ],
      },
      { t: "h2", id: "after", text: "4. What happens next" },
      {
        t: "ol",
        items: [
          "You get a **reference number** on the screen. Keep it and use it whenever you call or message about the request.",
          "We check part numbers, machine compatibility and stock, line by line. If something is unclear, we ask.",
          "You receive a **quotation** with prices, availability and how long it is valid.",
          "You confirm the quotation, and we arrange payment and delivery with you. Nothing is ordered and nothing is payable before that.",
        ],
      },
      {
        t: "note",
        text: "Buying for a factory? Our [spare parts purchasing checklist](/guides/garment-factory-spare-parts-purchasing-checklist) covers comparing quotations and checking the delivery.",
      },
    ],
  },
  bn: {
    title: "সেলাই মেশিনের পার্টসের বাল্ক কোটেশন কীভাবে চাইবেন",
    description:
      "এক্সেলে পার্টসের তালিকা কীভাবে সাজাবেন, প্রতিটি লাইনে কী লিখবেন, আর ফাইল, ছবি, কোম্পানির নাম ও BIN সহ রাকিব এন্টারপ্রাইজে কীভাবে বাল্ক কোটেশন চাইবেন।",
    blocks: [
      {
        t: "p",
        text: "সাইটে আমরা দাম দিই না; প্রতিটি অর্ডার শুরু হয় কোটেশন দিয়ে। একটি পার্টস হলে হোয়াটসঅ্যাপে একটি মেসেজই যথেষ্ট। তালিকা লম্বা হলে শুরুতে কয়েক মিনিট দিয়ে গুছিয়ে নিন — পরে বারবার প্রশ্ন-উত্তর করতে হবে না। তালিকা কীভাবে বানাবেন আর আমাদের [কোটেশন ফর্মে](/rfq) কী কী দেওয়া যায়, তা নিচে দেখুন।",
      },
      { t: "h2", id: "list", text: "১. তালিকা তৈরি করুন" },
      {
        t: "p",
        text: "প্রতিটি পার্টসের জন্য একটি লাইন। এক্সেলের সাজ যেমনই হোক, এই কলামগুলো থাকলেই চলবে:",
      },
      {
        t: "table",
        head: ["কলাম", "কী লিখবেন", "উদাহরণ"],
        rows: [
          ["**পার্ট নম্বর**", "শেষ অংশসহ পুরো নম্বর", "`B1109-552-H00`"],
          ["**বর্ণনা**", "পার্টসটিকে আপনারা যে নামে ডাকেন", "ববিন কেস"],
          ["**মেশিনের মডেল**", "মেশিনের প্লেট থেকে ব্র্যান্ড ও পুরো মডেল", "Juki `DDL-8700`"],
          ["**পরিমাণ**", "সংখ্যা; পিস না হলে এককও লিখুন", "২০"],
          ["**গ্রেড**", "শুধু জেনুইন, কম্প্যাটিবল, নাকি দুটোরই দাম চান", "শুধু জেনুইন"],
          ["**নোট**", "সাইজ, কতটা জরুরি, বা ছবির ফাইলের নাম", "জরুরি"],
        ],
        caption: "উদাহরণগুলো শুধু লেখার ধরন বোঝাতে; পার্টস ও মেশিন মিলিয়ে দেওয়া হয়নি।",
      },
      {
        t: "ul",
        items: [
          "**এক্সেলে পার্ট নম্বরের কলামটি আগে Text ফরম্যাটে নিন।** না হলে এক্সেল শুরুর শূন্য ফেলে দিতে পারে, বা `10-12`-এর মতো নম্বরকে তারিখ বানিয়ে ফেলতে পারে।",
          "**পার্ট নম্বর নেই?** বর্ণনা ও মেশিনের মডেল লিখে ছবি দিন। নম্বর কোথায় খুঁজবেন, দেখুন [পার্ট নম্বরের গাইডে](/guides/how-to-read-a-sewing-machine-part-number)।",
          "**নিডল ও বেল্টের** সাইজও লাগে: দেখুন [নিডল সিস্টেম ও সাইজ](/guides/industrial-needle-systems-and-sizes) এবং [টাইমিং বেল্ট চেনার উপায়](/guides/how-to-identify-a-timing-belt)।",
        ],
      },
      { t: "h2", id: "send", text: "২. পাঠানোর তিনটি উপায়" },
      {
        t: "ul",
        items: [
          "**ফাইল আপলোড করুন।** [কোটেশন অনুরোধে](/rfq) সর্বোচ্চ ৫টি ফাইল দেওয়া যায়, প্রতিটি ১০ MB পর্যন্ত: এক্সেল, CSV, PDF, অথবা JPG, PNG ও WEBP ছবি। তালিকা আবার টাইপ করতে হবে না।",
          "**সাইটেই তালিকা বানান।** [সার্চে](/search) পার্টস খুঁজে “কোটেশনে যোগ করুন” চাপুন। প্রতিটি লাইনে পরিমাণ ঠিক করা যায়, নোটও লেখা যায় — যেমন “শুধু জেনুইন”।",
          "**ফর্মে সরাসরি লিখুন**: পার্ট নম্বর, বর্ণনা, পরিমাণ ও মডেল নম্বর।",
        ],
      },
      {
        t: "p",
        text: "একই অনুরোধে তিনটি উপায়ই একসঙ্গে ব্যবহার করতে পারেন। এক অনুরোধে সর্বোচ্চ ২০০ লাইন দেওয়া যায়; এর বেশি হলে তালিকাটি ফাইল হিসেবে দিন।",
      },
      { t: "h2", id: "details", text: "৩. আপনার তথ্য দিন" },
      {
        t: "ul",
        items: [
          "**ফোন নম্বর** — যোগাযোগের তথ্যের মধ্যে শুধু এটিই আবশ্যক। অ্যাকাউন্ট বা লগইন লাগে না।",
          "**কোম্পানির নাম ও BIN** — আনুষ্ঠানিক কোটেশন বা ভ্যাট ইনভয়েস লাগলে দিন।",
          "**ডেলিভারি এলাকা** — তালিকা থেকে বেছে নিন বা জেলার নাম লিখুন, যাতে কোটেশনে ডেলিভারির হিসাব ধরা যায়। বিস্তারিত: [ডেলিভারি ও পেমেন্ট](/delivery)।",
          "**উত্তর কীভাবে চান** — হোয়াটসঅ্যাপ, ফোন কল বা ইমেইল।",
          "**নোট** — কতটা জরুরি, ডেলিভারির ঠিকানা, বা পুরো তালিকার জন্য প্রযোজ্য অন্য কিছু।",
        ],
      },
      { t: "h2", id: "after", text: "৪. এরপর কী হয়" },
      {
        t: "ol",
        items: [
          "স্ক্রিনে একটি **রেফারেন্স নম্বর** পাবেন। নম্বরটি রেখে দিন; এই অনুরোধ নিয়ে ফোন বা মেসেজ করলে সেটি জানান।",
          "আমরা প্রতিটি লাইনের পার্ট নম্বর, মেশিনের সঙ্গে মিল ও স্টক দেখি। কিছু পরিষ্কার না হলে জিজ্ঞেস করে নিই।",
          "আপনি **কোটেশন** পাবেন — দাম, প্রাপ্যতা ও কত দিন পর্যন্ত কোটেশনটি বহাল থাকবে, সবই লেখা থাকে।",
          "কোটেশন নিশ্চিত করলে পেমেন্ট ও ডেলিভারির ব্যবস্থা করি। তার আগে কোনো অর্ডার হয় না, টাকাও দিতে হয় না।",
        ],
      },
      {
        t: "note",
        text: "কারখানার জন্য কিনছেন? কোটেশন তুলনা ও মাল বুঝে নেওয়ার ধাপগুলো আছে আমাদের [স্পেয়ার পার্টস কেনার চেকলিস্টে](/guides/garment-factory-spare-parts-purchasing-checklist)।",
      },
    ],
  },
};

export default guide;
