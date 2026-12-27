import type { Guide } from "./types";

const guide: Guide = {
  slug: "garment-factory-spare-parts-purchasing-checklist",
  published: "2026-12-27",
  updated: "2026-12-27",
  tag: "CHECKLIST",
  en: {
    title: "Garment factory spare parts purchasing checklist",
    description:
      "A checklist for buying sewing machine spare parts for a garment factory: what to confirm before asking, how to compare quotations, and delivery checks.",
    blocks: [
      {
        t: "p",
        text: "Most wrong-part purchases start with a missing detail: half a part number, no machine model, or a quotation that doesn't say which grade it covers. This checklist is for the purchase officer and the maintenance team to work through together, from the first request to the stock register.",
      },
      { t: "h2", id: "before", text: "Before you ask for a price" },
      {
        t: "ul",
        items: [
          "The **full part number**, copied from the parts book, the packet or the old part ([how to find and read it](/guides/how-to-read-a-sewing-machine-part-number)).",
          "The **machine brand, model and sub-class** from the machine's plate, for every line.",
          "The **size** where the part has one: needle system and size, belt length and width, gauge.",
          "The **quantity**, and how many you already have in the store.",
          "**Genuine only, or is compatible acceptable?** Let the maintenance team decide this for each part, not once for the whole list ([what the terms mean](/guides/genuine-vs-compatible-parts)).",
          "**How urgent it is.** Mark the parts a stopped machine is waiting for, so they can be handled separately.",
          "The **old part**, kept until the new one is fitted and running.",
        ],
      },
      { t: "h2", id: "quote", text: "What the quotation should say" },
      {
        t: "table",
        head: ["Item", "Why it matters"],
        rows: [
          ["**Part number on every line**", "You can check it against your request and, later, against the packet."],
          ["**Parts brand and grade**", "A genuine and a compatible part can carry the same part number at different prices."],
          ["**Quantity and unit**", "Piece, set, packet or metre — the unit changes the price per piece."],
          ["**Availability**", "In stock, or to be sourced? One missing part can hold up the whole repair."],
          ["**Delivery time and charge**", "Compare the delivered cost, not only the unit price."],
          ["**VAT and invoice**", "Ask whether the price includes VAT, and give your BIN if you need a VAT invoice."],
          ["**Validity date**", "The price may change after it."],
        ],
      },
      { t: "h2", id: "compare", text: "Comparing quotations" },
      {
        t: "ul",
        items: [
          "Send every supplier the **same list**, with the same part numbers, quantities and grade.",
          "Compare line by line, and only **like with like**: genuine with genuine, compatible with compatible.",
          "If a supplier offers a **different part number**, ask why, and have maintenance approve it before you order.",
          "For a part you haven't bought from a supplier before, order a **small quantity** first and let maintenance try it.",
          "Before you pay, check that the **account details match** the quotation or invoice. If they have changed, call the supplier on a number you already know.",
        ],
      },
      { t: "h2", id: "receive", text: "When the parts arrive" },
      {
        t: "ol",
        items: [
          "Check that the parcel is sealed and undamaged. Photograph it if it isn't.",
          "Check part numbers and quantities against the invoice **and** your own order.",
          "Compare each part with the old one before it goes into the store.",
          "Report damaged, missing or wrong parts straight away. Suppliers set time limits; ours are in the [delivery](/policies/shipping) and [returns](/policies/returns) policies.",
          "Don't fit a part you may need to return. An installed or used part usually can't be exchanged.",
        ],
      },
      { t: "h2", id: "record", text: "Keep a record for next time" },
      {
        t: "ul",
        items: [
          "Store parts **with their label**, or write the part number on the bag.",
          "For each part, note the machine it went into, the date, the supplier and the grade.",
          "Every few months, list the parts you bought **more than once** and those that **stopped a machine**. Start with these when you decide what to keep in the store.",
          "Set a reorder quantity for each one from your own usage and the delivery time you actually get.",
        ],
      },
      {
        t: "note",
        text: "List ready? Send it as an Excel file or a photo with a [quote request](/rfq). The steps are in [how to request a bulk quotation](/guides/how-to-request-a-bulk-quotation-for-sewing-machine-parts).",
      },
    ],
  },
  bn: {
    title: "গার্মেন্টস কারখানার স্পেয়ার পার্টস কেনার চেকলিস্ট",
    description:
      "গার্মেন্টস কারখানার জন্য সেলাই মেশিনের স্পেয়ার পার্টস কেনার চেকলিস্ট: দাম চাওয়ার আগে কী জানবেন, কোটেশন কীভাবে তুলনা করবেন, মাল পেলে কী মিলিয়ে দেখবেন।",
    blocks: [
      {
        t: "p",
        text: "ভুল পার্টস কেনার শুরুটা বেশির ভাগ সময় একটি বাদ পড়া তথ্য থেকে: অর্ধেক পার্ট নম্বর, মেশিনের মডেল নেই, কিংবা কোটেশনে লেখা নেই পার্টসটি জেনুইন না কম্প্যাটিবল। পারচেজ অফিসার ও মেইনটেন্যান্স টিম একসঙ্গে বসে এই চেকলিস্ট মিলিয়ে নিতে পারেন — চাহিদা দেওয়া থেকে স্টক রেজিস্টারে তোলা পর্যন্ত।",
      },
      { t: "h2", id: "before", text: "দাম চাওয়ার আগে" },
      {
        t: "ul",
        items: [
          "**পুরো পার্ট নম্বর** — পার্টস বুক, প্যাকেট বা পুরোনো পার্টস দেখে লিখুন ([কোথায় পাবেন, কীভাবে পড়বেন](/guides/how-to-read-a-sewing-machine-part-number))।",
          "প্রতিটি লাইনের জন্য মেশিনের প্লেট থেকে **ব্র্যান্ড, মডেল ও সাব-ক্লাস**।",
          "যে পার্টসের সাইজ আছে তার **সাইজ**: নিডলের সিস্টেম ও সাইজ, বেল্টের দৈর্ঘ্য ও চওড়া, গেজ।",
          "**কতগুলো লাগবে**, আর স্টোরে এখন কতগুলো আছে।",
          "**শুধু জেনুইন, নাকি কম্প্যাটিবলও চলবে?** পুরো তালিকার জন্য একবারে নয়, প্রতিটি পার্টসের জন্য আলাদা করে মেইনটেন্যান্স টিম ঠিক করুক ([কোন শব্দের কী মানে](/guides/genuine-vs-compatible-parts))।",
          "**কতটা জরুরি।** যে পার্টসের জন্য মেশিন বন্ধ আছে সেগুলো চিহ্নিত করুন, যাতে আলাদা করে আগে দেখা যায়।",
          "**পুরোনো পার্টসটি** ফেলবেন না — নতুনটি লাগিয়ে মেশিন চালু হওয়া পর্যন্ত রেখে দিন।",
        ],
      },
      { t: "h2", id: "quote", text: "কোটেশনে যা যা থাকা উচিত" },
      {
        t: "table",
        head: ["বিষয়", "কেন দরকার"],
        rows: [
          ["**প্রতি লাইনে পার্ট নম্বর**", "আপনার চাহিদার সঙ্গে, পরে প্যাকেটের সঙ্গেও মিলিয়ে দেখা যায়।"],
          ["**পার্টসের ব্র্যান্ড ও গ্রেড**", "একই পার্ট নম্বরে জেনুইন ও কম্প্যাটিবল দুটোই হতে পারে, দাম আলাদা।"],
          ["**পরিমাণ ও একক**", "পিস, সেট, প্যাকেট না মিটার — এককের ওপর প্রতি পিসের দাম নির্ভর করে।"],
          ["**প্রাপ্যতা**", "স্টকে আছে, নাকি আনতে হবে? একটি পার্টসের জন্য পুরো মেরামত আটকে থাকতে পারে।"],
          ["**ডেলিভারির সময় ও খরচ**", "শুধু পার্টসের দাম নয়, হাতে পাওয়া পর্যন্ত মোট খরচ তুলনা করুন।"],
          ["**ভ্যাট ও ইনভয়েস**", "দামে ভ্যাট ধরা আছে কি না জেনে নিন; ভ্যাট ইনভয়েস লাগলে আপনার BIN দিন।"],
          ["**মেয়াদ**", "মেয়াদের পরে দাম বদলাতে পারে।"],
        ],
      },
      { t: "h2", id: "compare", text: "কোটেশন তুলনা করা" },
      {
        t: "ul",
        items: [
          "সব সরবরাহকারীকে **একই তালিকা** দিন — একই পার্ট নম্বর, পরিমাণ ও গ্রেড।",
          "লাইন ধরে ধরে মেলান, এবং **একই জিনিসের সঙ্গে একই জিনিস**: জেনুইনের সঙ্গে জেনুইন, কম্প্যাটিবলের সঙ্গে কম্প্যাটিবল।",
          "কেউ **অন্য পার্ট নম্বর** দিলে কারণ জিজ্ঞেস করুন, আর অর্ডারের আগে মেইনটেন্যান্সের সম্মতি নিন।",
          "কোনো সরবরাহকারীর কাছ থেকে একটি পার্টস প্রথমবার কিনলে আগে **অল্প পরিমাণে** নিন, মেইনটেন্যান্স লাগিয়ে দেখুক।",
          "টাকা দেওয়ার আগে কোটেশন বা ইনভয়েসের সঙ্গে **অ্যাকাউন্টের তথ্য মিলিয়ে নিন**। বদলে গিয়ে থাকলে আগে থেকে জানা নম্বরে সরবরাহকারীকে ফোন করুন।",
        ],
      },
      { t: "h2", id: "receive", text: "মাল হাতে পেলে" },
      {
        t: "ol",
        items: [
          "প্যাকেট সিল করা ও অক্ষত আছে কি না দেখুন। না থাকলে ছবি তুলে রাখুন।",
          "ইনভয়েস **এবং** নিজেদের অর্ডার — দুটোর সঙ্গেই পার্ট নম্বর ও পরিমাণ মিলিয়ে নিন।",
          "স্টোরে তোলার আগে প্রতিটি পার্টস পুরোনোটির সঙ্গে মিলিয়ে দেখুন।",
          "ভাঙা, কম বা ভুল পার্টস পেলে সঙ্গে সঙ্গে জানান। সরবরাহকারীদের সময়সীমা থাকে; আমাদেরটি আছে [ডেলিভারি](/policies/shipping) ও [রিটার্ন](/policies/returns) নীতিমালায়।",
          "ফেরত দিতে হতে পারে এমন পার্টস মেশিনে লাগাবেন না। লাগানো বা ব্যবহার করা পার্টস সাধারণত বদলানো যায় না।",
        ],
      },
      { t: "h2", id: "record", text: "পরের বারের জন্য হিসাব রাখুন" },
      {
        t: "ul",
        items: [
          "পার্টস **লেবেলসহ** রাখুন, অথবা ব্যাগের গায়ে পার্ট নম্বর লিখে রাখুন।",
          "কোন পার্টস কোন মেশিনে লাগল, তারিখ, সরবরাহকারী ও গ্রেড লিখে রাখুন।",
          "কয়েক মাস পরপর দেখুন কোন পার্টস **একাধিকবার** কিনেছেন, আর কোনটির জন্য **মেশিন বন্ধ** ছিল। স্টোরে কী রাখবেন, তা ঠিক করা এগুলো দিয়েই শুরু করুন।",
          "নিজেদের ব্যবহারের হিসাব আর বাস্তবে ডেলিভারি পেতে যত দিন লাগে, তা দেখে প্রতিটির রি-অর্ডারের পরিমাণ ঠিক করুন।",
        ],
      },
      {
        t: "note",
        text: "তালিকা তৈরি? এক্সেল ফাইল বা ছবি হিসেবে [কোটেশন অনুরোধে](/rfq) পাঠান। ধাপগুলো আছে [বাল্ক কোটেশন চাওয়ার গাইডে](/guides/how-to-request-a-bulk-quotation-for-sewing-machine-parts)।",
      },
    ],
  },
};

export default guide;
