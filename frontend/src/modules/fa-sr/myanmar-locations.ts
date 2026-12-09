/** Option B address: Region → Township → City cascade + Detail (all optional). */

export type NamedPlace = {
  value: string;
  label: string;
};

export type MyanmarTownship = NamedPlace & {
  cities: NamedPlace[];
};

export type MyanmarRegion = NamedPlace & {
  townships: MyanmarTownship[];
};

function city(value: string, en: string): NamedPlace {
  return { value, label: `${value} (${en})` };
}

/** Township with its local cities (at least the township seat). */
function township(value: string, en: string, extraCities: NamedPlace[] = []): MyanmarTownship {
  const seat = city(value, en);
  const cities = [seat];
  for (const c of extraCities) {
    if (!cities.some((x) => x.value === c.value)) cities.push(c);
  }
  return { value, label: seat.label, cities };
}

const YANGON_CITY = city("ရန်ကုန်", "Yangon");
const MANDALAY_CITY = city("မန္တလေး", "Mandalay");
const NAYPYIDAW_CITY = city("နေပြည်တော်", "Naypyidaw");

export const MYANMAR_REGIONS: MyanmarRegion[] = [
  {
    value: "ကချင်ပြည်နယ်",
    label: "ကချင်ပြည်နယ် (Kachin)",
    townships: [
      township("မြစ်ကြီးနား", "Myitkyina"),
      township("ဗန်းမော်", "Bhamo"),
      township("မိုးညှင်း", "Mohnyin"),
      township("မိုးကောင်း", "Mogaung"),
      township("ဖားကန့်", "Hpakant"),
      township("ဝိုင်းမော်", "Waingmaw"),      township("ချီဖွေ", "Chipwi"),
      township("ဒေါ့ဖုန်းယန်", "Dawthponeyan"),
      township("ဟိုပင်", "Hopin"),
      township("ဆဒုံး", "Sadung"),
      township("အင်ဂျန်းယန်", "Injangyang"),
      township("ကာမိုင်း", "Kamaing"),
      township("ကန်ပိုက်တီ", "Kan Yeik Ti"),
      township("ခေါင်လန်ဖူး", "Khaunglanhpu"),
      township("ခေါ်ဘူဒဲ", "Hkawbude"),
      township("လွယ်ဂျယ်", "Lwe Ge"),
      township("မချမ်းဘော", "Machanbaw"),
      township("မံစီ", "Mansi"),
      township("မိုးမောက်", "Momauk"),
      township("မြို့လှ", "Myohlamyo"),
      township("နောင်မွန်း", "Nawngmun"),
      township("ပန်နန်းဒင်", "Pannandin"),
      township("ပန်ဝါ", "Pang War"),
      township("ပူတာအို", "Puta-O"),
      township("ဆော့လော်", "Tsawlaw"),
      township("ရှင်ဗွေယန်", "Shin Bway Yan"),
      township("ရွှေကူ", "Shwegu"),
      township("ဆင်ဘို", "Sinbo"),
      township("ဆွမ်ပရာဘွမ်", "Sumprabum"),
      township("တနိုင်း", "Tanai"),

    ],
  },
  {
    value: "ကယားပြည်နယ်",
    label: "ကယားပြည်နယ် (Kayah)",
    townships: [
      township("လွိုင်ကော်", "Loikaw"),
      township("ဒီမောဆို", "Demoso"),
      township("ဖရူဆို", "Hpruso"),
      township("ဘောလခဲ", "Bawlakhe"),      township("ဒီးမော့ဆို", "Di Maw So"),
      township("မယ်စဲ", "Meisi"),
      township("ဖားဆောင်း", "Hpasawng"),
      township("ရှားတော", "Shar Daw"),
      township("ရွာသစ်", "Ywarthit"),

    ],
  },
  {
    value: "ကရင်ပြည်နယ်",
    label: "ကရင်ပြည်နယ် (Kayin)",
    townships: [
      township("ဘားအံ", "Hpa-an"),
      township("မြဝတီ", "Myawaddy"),
      township("ကော့ကရိတ်", "Kawkareik"),
      township("သံတောင်ကြီး", "Thandaunggyi"),
      township("လှိုင်းဘွဲ့", "Hlaingbwe"),
      township("ဖာပွန်", "Hpapun"),      township("ဘောဂလိ", "Baw Ga Li"),
      township("ကမမောင်း", "Ka Ma Maung"),
      township("ကျုံဒိုး", "Kyondoe"),
      township("ကြာအင်းဆိပ်ကြီး", "Kyainseikgyi"),
      township("လိပ်သို", "Leik Tho"),
      township("ဘုရားသုံးဆူ", "Hpayarthonesu"),
      township("ပိုင်ကျုံ", "Paing Kyon"),
      township("ရှမ်းရွာသစ်", "Shan Ywar Thit"),
      township("စုကလိ", "Su Ka Li"),
      township("သံတောင်", "Thandaung"),
      township("ဝေါလေမြိုင် (ဝေါလေ)", "Wale Myaing"),

    ],
  },
  {
    value: "ချင်းပြည်နယ်",
    label: "ချင်းပြည်နယ် (Chin)",
    townships: [
      township("ဟားခါး", "Hakha"),
      township("ဖလမ်း", "Falam"),
      township("တီးတိန်", "Tedim"),
      township("မတူပီ", "Matupi"),
      township("မင်းတပ်", "Mindat"),      township("ကျီခါး", "Cikha"),
      township("ထန်တလန်", "Thantlang"),
      township("ကန်ပက်လက်", "Kanpetlet"),
      township("ပလက်ဝ", "Paletwa"),
      township("ရိခေါ်ဒါရ်", "Rih Khua Dal"),
      township("ဆမီး", "Sami"),
      township("တွန်းဇန်", "Ton Zaung"),
      township("ရေဇွာ", "Rezua"),

    ],
  },
  {
    value: "စစ်ကိုင်းတိုင်းဒေသကြီး",
    label: "စစ်ကိုင်းတိုင်းဒေသကြီး (Sagaing)",
    townships: [
      township("စစ်ကိုင်း", "Sagaing"),
      township("မုံရွာ", "Monywa"),
      township("ရွှေဘို", "Shwebo"),
      township("ကလေး", "Kalay"),
      township("ကသာ", "Katha"),
      township("ကန့်ဘလူ", "Kanbalu"),
      township("ယင်းမာပင်", "Yinmabin"),
      township("တမူး", "Tamu"),      township("အရာတော်", "Ayadaw"),
      township("ဗန်းမောက်", "Banmauk"),
      township("ဘုတလင်", "Budalin"),
      township("ချောင်းဦး", "Chaung-U"),
      township("ဒီပဲယင်း", "Tabayin"),
      township("ဒုံဟီး", "Don Hee"),
      township("ခန္တီး", "Hkamti"),
      township("ဟုမ္မလင်း", "Homalin"),
      township("ထန်ပါခွေ", "Htan Par Kway"),
      township("ထီးချိုင့်", "Tigyaing"),
      township("အင်းတော်", "Indaw"),
      township("ကလေးဝ", "Kalewa"),
      township("ကနီ", "Kani"),
      township("ကောလင်း", "Kawlin"),
      township("ခါမ်းပါတ်", "Kham Pat"),
      township("ခင်ဦး", "Khin-U"),
      township("ကျောက်မြောင်း", "Kyauk Myaung"),
      township("ကျွန်းလှ", "Kyunhla"),
      township("လဟယ်", "Lahe"),
      township("လေရှီး", "Lay Shi"),
      township("မော်လိုက်", "Mawlaik"),
      township("မင်းကင်း", "Mingin"),
      township("မြင်းမူ", "Myinmu"),
      township("မိုပိုင်းလွတ်", "Mo Paing Lut"),
      township("မြောင်", "Myaung"),
      township("မြို့သစ်", "Myothit"),
      township("နန်းယွန်း", "Nanyun"),
      township("ပုလဲ", "Pale"),
      township("ပန်ဆောင်", "Pansaung"),
      township("ဖောင်းပြင်", "Paungbyin"),
      township("ပင်လည်ဘူး", "Pin Le Bu"),
      township("ဆားလင်းကြီး", "Salingyi"),
      township("ဆွမ္မရာ", "Sum Ma Rar"),
      township("တန့်ဆည်", "Taze"),
      township("ဝက်လက်", "Wetlet"),
      township("ဝန်းသို", "Wuntho"),
      township("ရေဦး", "Ye-U"),

    ],
  },
  {
    value: "တနင်္သာရီတိုင်းဒေသကြီး",
    label: "တနင်္သာရီတိုင်းဒေသကြီး (Tanintharyi)",
    townships: [
      township("ထားဝယ်", "Dawei"),
      township("မြိတ်", "Myeik"),
      township("ကော့သောင်း", "Kawthaung"),
      township("ပုလော", "Palaw"),
      township("သရက်ချောင်း", "Thayetchaung"),      township("ဘုတ်ပြင်း", "Bokpyin"),
      township("ကလိန်အောင်", "Kaleinaung"),
      township("ကရသူရိ", "Ka Ra Thu Ri"),
      township("ခမောက်ကြီး", "Khamaukgyi"),
      township("ကျွန်းစု", "Kyunsu"),
      township("လောင်းလုံး", "Loung Lon"),
      township("မေတ္တာ", "Myit Ta"),
      township("ပလောက်", "Palauk"),
      township("ပြည်ကြီးမဏ္ဍိုင်", "Pyigyimandaing"),
      township("တနင်္သာရီ", "Tanintharyi"),
      township("ရေဖြူ", "Yebyu"),

    ],
  },
  {
    value: "ပဲခူးတိုင်းဒေသကြီး",
    label: "ပဲခူးတိုင်းဒေသကြီး (Bago)",
    townships: [
      township("ပဲခူး", "Bago"),
      township("ပြည်", "Pyay"),
      township("သာယာဝတီ", "Thayarwady"),
      township("တောင်ငူ", "Taungoo"),
      township("ညောင်လေးပင်", "Nyaunglebin"),
      township("ဒိုက်ဦး", "Daik-U"),
      township("ဖြူး", "Phyu"),      township("ကြို့ပင်ကောက်", "Gyobingauk"),
      township("ထန်းတပင်", "Htantabin"),
      township("ကဝ", "Kawa"),
      township("ကေတုမတီ", "Kaytumati"),
      township("ကျောက်ကြီး", "Kyaukkyi"),
      township("ကျောက်တံခါး", "Kyauktaga"),
      township("လက်ပံတန်း", "Letpadan"),
      township("မဒေါက်", "Madauk"),
      township("မင်းလှ", "Minhla"),
      township("မိုးညို", "Monyo"),
      township("နတ်တလင်း", "Nattalin"),
      township("အုတ်တွင်း", "Oktwin"),
      township("အုတ်ဖို", "Okpho"),
      township("ပန်းတောင်း", "Padaung"),
      township("ပဲနွယ်ကုန်း", "Penwegon"),
      township("ပေါက်ခေါင်း", "Paukkhaung"),
      township("ပေါင်းတည်", "Paungde"),
      township("ပေါင်းတလည်", "Paungdale"),
      township("ပြွန်တန်ဆာ", "Pyuntasa"),
      township("ရွှေတောင်", "Shwedaung"),
      township("ရွှေကျင်", "Shwegyin"),
      township("သနပ်ပင်", "Thanatpin"),
      township("သဲကုန်း", "Thegon"),
      township("သုံးဆယ်", "Thonse"),
      township("ဝေါ", "Waw"),
      township("ရေတာရှည်", "Yedashe"),
      township("ဇီးကုန်း", "Zigon"),

    ],
  },
  {
    value: "မကွေးတိုင်းဒေသကြီး",
    label: "မကွေးတိုင်းဒေသကြီး (Magway)",
    townships: [
      township("မကွေး", "Magway"),
      township("ပခုက္ကူ", "Pakokku"),
      township("မင်းဘူး", "Minbu"),
      township("ချောက်", "Chauk"),
      township("ရေနံချောင်း", "Yenangyaung"),
      township("ဂန့်ဂေါ", "Gangaw"),
      township("သရက်", "Thayet"),      township("အောင်လံ", "Aunglan"),
      township("ဆော", "Saw"),
      township("ထီးလင်း", "Tilin"),
      township("ကံမ", "Kamma"),
      township("ကျောက်ထု", "Kyaukhtu"),
      township("မင်းလှ", "Minhla"),
      township("မင်းတုန်း", "Mindon"),
      township("မြိုင်", "Myaing"),
      township("မြို့သစ်", "Myothit"),
      township("နတ်မောက်", "Natmauk"),
      township("ငဖဲ", "Ngape"),
      township("ပေါက်", "Pauk"),
      township("ပွင့်ဖြူ", "Pwintbyu"),
      township("စကု", "Saku"),
      township("စလင်း", "Salin"),
      township("စေတုတ္တရာ", "Sidoktaya"),
      township("ဆိပ်ဖြူ", "Seikphyu"),
      township("ဆင်ပေါင်ဝဲ", "Sinbaungwe"),
      township("တောင်တွင်းကြီး", "Taungdwingyi"),
      township("ရေစကြို", "Yesagyo"),

    ],
  },
  {
    value: "မန္တလေးတိုင်းဒေသကြီး",
    label: "မန္တလေးတိုင်းဒေသကြီး (Mandalay)",
    townships: [
      township("ချမ်းအေးသာစံ", "Chanayethazan", [MANDALAY_CITY]),
      township("မဟာအောင်မြေ", "Mahaaungmye", [MANDALAY_CITY]),
      township("အောင်မြေသာစံ", "Aungmyethazan", [MANDALAY_CITY]),
      township("ချမ်းမြသာစည်", "Chanmyathazi", [MANDALAY_CITY]),
      township("ပြည်ကြီးတံခွန်", "Pyigyidagun", [MANDALAY_CITY]),
      township("အမရပူရ", "Amarapura", [MANDALAY_CITY]),
      township("ပုသိမ်ကြီး", "Patheingyi", [MANDALAY_CITY]),
      township("မတ္တရာ", "Madaya"),
      township("မိတ္ထီလာ", "Meiktila"),
      township("ညောင်ဦး", "Nyaung-U"),
      township("ကျောက်ဆည်", "Kyaukse"),
      township("မြင်းခြံ", "Myingyan"),
      township("တောင်သာ", "Taungtha"),
      township("ဝမ်းတွင်း", "Wundwin"),
      township("သပိတ်ကျင်း", "Thabeikkyin"),
      township("ပြင်ဦးလွင်", "Pyin Oo Lwin"),      township("အောင်မြေသာဇံ", "Aungmyaythazan"),
      township("ဒက္ခိဏသီရိ", "Det Khi Na Thi Ri"),
      township("ကူမဲ", "Ku Me"),
      township("ကျောက်ပန်းတောင်း", "Kyaukpadaung"),
      township("လယ်ဝေး", "Lewe"),
      township("မလှိုင်", "Mahlaing"),
      township("မိုးကုတ်", "Mogoke"),
      township("မြစ်သား", "Myittha"),
      township("နွားထိုးကြီး", "Natogyi"),
      township("ငါ့သရောက်", "Nga Tha Yauk"),
      township("ငါန်းဇွန်", "Ngazun"),
      township("ဥတ္တရသီရိ", "Oke Ta Ra Thi Ri"),
      township("ပုဗ္ဗသီရိ", "Poke Ba Thi Ritown"),
      township("ပျော်ဘွယ်", "Pyawbwe"),
      township("ပျဉ်းမနား", "Pyinmana"),
      township("စဉ့်ကိုင်", "Sintgaing"),
      township("စဉ့်ကူး", "Singu"),
      township("တကောင်း", "Takaung"),
      township("တံတားဦး", "Tada-U"),
      township("တပ်ကုန်း", "Tatkon"),
      township("သာစည်", "Thazi"),
      township("ရမည်းသင်း", "Yamethin"),
      township("ဇမ္ဗူသီရိ", "Za Bu Thi Ri"),
      township("ဇေယျာသီရိ", "Zay Yar Thi Ri"),

    ],
  },
  {
    value: "မွန်ပြည်နယ်",
    label: "မွန်ပြည်နယ် (Mon)",
    townships: [
      township("မော်လမြိုင်", "Mawlamyine"),
      township("သထုံ", "Thaton"),
      township("ကျိုက်ထို", "Kyaikto"),
      township("ပေါင်", "Paung"),
      township("မုဒုံ", "Mudon"),
      township("ရေး", "Ye"),
      township("ချောင်းဆုံ", "Chaungzon"),      township("ဘီးလင်း", "Bi Lin"),
      township("ခေါဇာ", "Khawzar"),
      township("ကျိုက္ခမီ", "Kyaik Kha Mi"),
      township("ကျိုက်မရော", "Kyaikmaraw"),
      township("လမိုင်း", "Lamaing"),
      township("သံဖြူဇရပ်", "Thanbyuzayat"),

    ],
  },
  {
    value: "ရခိုင်ပြည်နယ်",
    label: "ရခိုင်ပြည်နယ် (Rakhine)",
    townships: [
      township("စစ်တွေ", "Sittwe"),
      township("ကျောက်ဖြူ", "Kyaukphyu"),
      township("သံတွဲ", "Thandwe"),
      township("မြောက်ဦး", "Mrauk-U"),
      township("ပုဏ္ဏားကျွန်း", "Ponnagyun"),
      township("အမ်း", "Ann"),
      township("တောင်ကုတ်", "Taungup"),      township("ဘူးသီးတောင်", "Buthidaung"),
      township("ဂွ", "Gwa"),
      township("ကျောက်တော်", "Kyauktaw"),
      township("ကျိန္တလီ", "Kyeintali"),
      township("မအီ", "Ma-Ei"),
      township("မာန်အောင်", "Munaung"),
      township("မင်းပြား", "Minbya"),
      township("မြေပုံ", "Myebon"),
      township("ပေါက်တော", "Pauktaw"),
      township("တောင်ပြိုလက်ဝဲ", "Taung Pyo"),
      township("ရသေ့တောင်", "Rathedaung"),
      township("ရမ်းဗြဲ", "Ramree"),

    ],
  },
  {
    value: "ရန်ကုန်တိုင်းဒေသကြီး",
    label: "ရန်ကုန်တိုင်းဒေသကြီး (Yangon)",
    townships: [
      township("အလုံ", "Ahlone", [YANGON_CITY]),
      township("ဗဟန်း", "Bahan", [YANGON_CITY]),
      township("ဗိုလ်တထောင်", "Botataung", [YANGON_CITY]),
      township("ကိုကိုးကျွန်း", "Cocokyun", [YANGON_CITY]),
      township("ဒဂုံ", "Dagon", [YANGON_CITY]),
      township("ဒဂုံဆိပ်ကမ်း", "Dagon Seikkan", [YANGON_CITY]),
      township("ဒလ", "Dala", [YANGON_CITY]),
      township("ဒေါပုံ", "Dawbon", [YANGON_CITY]),
      township("ဒဂုံမြို့သစ် (အရှေ့)", "East Dagon", [YANGON_CITY]),
      township("လှိုင်", "Hlaing", [YANGON_CITY]),
      township("လှိုင်သာယာ", "Hlaingtharya", [YANGON_CITY]),
      township("လှည်းကူး", "Hlegu", [YANGON_CITY]),
      township("မှော်ဘီ", "Hmawbi", [YANGON_CITY]),
      township("ထန်းတပင်", "Htantabin", [YANGON_CITY]),
      township("အင်းစိန်", "Insein", [YANGON_CITY]),
      township("ကမာရွတ်", "Kamayut", [YANGON_CITY]),
      township("ကော့မှူး", "Kawhmu", [YANGON_CITY]),
      township("ခရမ်း", "Kayan", [YANGON_CITY]),
      township("ကွမ်းခြံကုန်း", "Kungyangon", [YANGON_CITY]),
      township("ကျောက်တံတား", "Kyauktada", [YANGON_CITY]),
      township("ကျောက်တန်း", "Kyauktan", [YANGON_CITY]),
      township("ကြည့်မြင်တိုင်", "Kyimyindaing", [YANGON_CITY]),
      township("လမ်းမတော်", "Lanmadaw", [YANGON_CITY]),
      township("လသာ", "Latha", [YANGON_CITY]),
      township("မရမ်းကုန်း", "Mayangone", [YANGON_CITY]),
      township("မင်္ဂလာဒုံ", "Mingaladon", [YANGON_CITY]),
      township("မင်္ဂလာတောင်ညွန့်", "Mingalar Taung Nyunt", [YANGON_CITY]),
      township("ဒဂုံမြို့သစ် (မြောက်)", "North Dagon", [YANGON_CITY]),
      township("မြောက်ဥက္ကလာပ", "North Okkalapa", [YANGON_CITY]),
      township("ပန်းဘဲတန်း", "Pabedan", [YANGON_CITY]),
      township("ပုဇွန်တောင်", "Pazundaung", [YANGON_CITY]),
      township("စမ်းချောင်း", "Sanchaung", [YANGON_CITY]),
      township("ဆိပ်ကြီးခနောင်တို", "Seikkyi Kanaungto", [YANGON_CITY]),
      township("ရွှေပြည်သာ", "Shwepyitha", [YANGON_CITY]),
      township("ဒဂုံမြို့သစ် (တောင်)", "South Dagon", [YANGON_CITY]),
      township("တောင်ဥက္ကလာပ", "South Okkalapa", [YANGON_CITY]),
      township("တိုက်ကြီး", "Taikkyi", [YANGON_CITY]),
      township("တမွေ", "Tamwe", [YANGON_CITY]),
      township("သာကေတ", "Thaketa", [YANGON_CITY]),
      township("သန်လျင်", "Thanlyin", [YANGON_CITY]),
      township("သင်္ဃန်းကျွန်", "Thingangyun", [YANGON_CITY]),
      township("သုံးခွ", "Thongwa", [YANGON_CITY]),
      township("တွံတေး", "Twante", [YANGON_CITY]),
      township("ရန်ကင်း", "Yankin", [YANGON_CITY]),      township("ဒဂုံမြို့သစ် (အရှေ့ပိုင်း)", "Dagon Myothit(East)"),
      township("ဒဂုံမြို့သစ် (ဆိပ်ကမ်း)", "Dagon Myothit(Seikkan)"),
      township("ဆိပ်ကမ်း", "Seikkan"),
      township("တံတား", "Tadar"),

    ],
  },
  {
    value: "ရှမ်းပြည်နယ်",
    label: "ရှမ်းပြည်နယ် (Shan)",
    townships: [
      township("တောင်ကြီး", "Taunggyi"),
      township("လားရှိုး", "Lashio"),
      township("ကျိုင်းတုံ", "Kengtung"),
      township("မူဆယ်", "Muse"),
      township("ကလော", "Kalaw"),
      township("ညောင်ရွှေ", "Nyaungshwe"),
      township("ဟိုပုံး", "Hopong"),
      township("သီပေါ", "Hsipaw"),
      township("ကျောက်မဲ", "Kyaukme"),
      township("မိုင်းဆတ်", "Monghsat"),
      township("တာချီလိတ်", "Tachileik"),      township("အောင်ပန်း", "Aungpan"),
      township("အေးသာယာ", "Ayetharyar"),
      township("ချင်းရွှေဟော်", "Chinshwehaw"),
      township("ဟဲဟိုး", "He Hoe"),
      township("ဟိုမိန်း", "Homein"),
      township("ဟိုပန်", "Hopang"),
      township("ဆီဆိုင်", "Hsihseng"),
      township("အင်တော", "In Daw-Shan"),
      township("ကာလိ", "Karli"),
      township("ကျေးသီး", "Kehsi"),
      township("ကျိုင်းလပ်", "Kenglat"),
      township("ကျိုင်းတောင်း", "Kengtawng"),
      township("ခိုလမ်", "Kho Lan"),
      township("ကုန်းကြမ်း", "Kon Gyan"),
      township("ကွန်ဟိန်း", "Kunhing"),
      township("ကွမ်းလုံ", "Kunlong"),
      township("ကွတ်ခိုင်", "Kut Kai"),
      township("ကျောက်တလုံးကြီး", "Kyauktalonegyi"),
      township("လောက်ကိုင်", "Laukkaing"),
      township("လဲချား", "Laihka"),
      township("လင်းခေး", "Lin Khe"),
      township("လွိုင်လင်", "Loilen"),
      township("မဘိမ်း", "Ma Bane"),
      township("မက်မန်း", "Matman"),
      township("မန်ဟျိုး (မန်ဟီးရိုး)", "Man He Ro"),
      township("မန်ဖန့်", "Manhpant"),
      township("မန်တုံ", "Manton"),
      township("မန်ကန်", "Mankan"),
      township("မောက်မယ်", "Mawkmai"),
      township("မော်ထိုက်", "Maw Hteik"),
      township("မုံးထ", "Mine Htone"),
      township("မိုင်းခတ်", "Mine Kat"),
      township("မိုင်းခုတ်", "Mongkhoke"),
      township("မိုင်းကာ", "Mine Koke"),
      township("မိုင်းလား", "Mongla"),
      township("မိုင်းလုံ", "Monglon"),
      township("မိုင်းမော", "Mong Maoe"),
      township("မိုင်းနောင်", "Mongnawng"),
      township("မိုင်းငေါ့", "Mine Ngaw"),
      township("မိုင်းပေါက်", "Mong Pawk"),
      township("မိုင်းဖြတ်", "Monghpyak"),
      township("မိုင်းပျဉ်း", "Mine Pyin"),
      township("မိုင်းတုံ", "Mongton"),
      township("မိုင်းရယ်", "Mongyai"),
      township("မိုင်းယန်း", "Mine Yan"),
      township("မိုင်းယောင်း", "Mongyawng"),
      township("မိုင်းပန်", "Mongpan"),
      township("မိုင်းစံ (မုန်းဆန်း)", "Minesan-Monsan"),
      township("မိုင်းရှူး", "Monghsu"),
      township("မိုးမိတ်", "Mongmit"),
      township("မိုးနဲ", "Mongnai"),
      township("မုန်းကိုး", "Monekoe"),
      township("နမ္မတူ", "Namtu"),
      township("နားဖန်", "Na Phang"),
      township("နမ့်ခမ်း", "Nam Kham"),
      township("နမ့်ဆန်", "Namhsan"),
      township("နောင်ချို", "Nawnghkio"),
      township("နောင်တရား", "Naungtayar"),
      township("ပန်လုံ", "Pan Lon"),
      township("ပန်ဝိုင်", "Pan Wine"),
      township("ပင်လုံ", "Pinlon"),
      township("ပန်ဆိုင်း (ကြူကုတ်)", "Pansai(Kyu Kute)"),
      township("ပန်ဆန်း (ပန်ခမ်း)", "Pansan-Pankham"),
      township("ပန်ယန်း", "Pang Yang"),
      township("ဖယ်ခုံ", "Pekon"),
      township("ပင်းတယ", "Pindaya"),
      township("ပင်လောင်း", "Pinlaung"),
      township("ရွှေညောင်", "Shwenyaung"),
      township("တာလေ", "Tarlay"),
      township("တာမိုးညဲ", "Tarmoenye"),
      township("တန့်ယန်း", "Tangyan"),
      township("သိန္နီ", "Hseni"),
      township("တုံတာ", "Tone Tar"),
      township("ရပ်စောက်", "Yat Sauk"),
      township("ရွာငံ", "Ywangan"),

    ],
  },
  {
    value: "ဧရာဝတီတိုင်းဒေသကြီး",
    label: "ဧရာဝတီတိုင်းဒေသကြီး (Ayeyarwady)",
    townships: [
      township("ပုသိမ်", "Pathein"),
      township("ဟင်္သာတ", "Hinthada"),
      township("မြောင်းမြ", "Myaungmya"),
      township("မအူပင်", "Maubin"),
      township("ဖျာပုံ", "Pyapon"),
      township("ဘိုကလေး", "Bogale"),
      township("ကျုံပျော်", "Kyonpyaw"),
      township("ကျောင်းကုန်း", "Kyaunggon"),
      township("ငပုတော", "Ngapudaw"),      township("အမာ", "Ahmar"),
      township("ဓနုဖြူ", "Danubyu"),
      township("ဒေးဒရဲ", "Dedaye"),
      township("အိမ်မဲ", "Einme"),
      township("ဟိုင်းကြီးကျွန်း", "Hainggyikyun"),
      township("အင်္ဂပူ", "Ingapu"),
      township("ကန်ကြီးထောင့်", "Kangyidaunt"),
      township("ကျိုက်လတ်", "Kyaiklat"),
      township("ကြံခင်း", "Kyangin"),
      township("လပွတ္တာ", "La But Ta"),
      township("လေးမျက်နှာ", "Lemyethna"),
      township("မော်လမြိုင်ကျွန်း", "Mawlamyinegyun"),
      township("မြန်အောင်", "Myanaung"),
      township("ငသိုင်းချောင်း", "Nga Thaing Chaung"),
      township("ငရုတ်ကောင်း", "Ngayokekaung"),
      township("ငွေဆောင်", "Ngwesaung"),
      township("ညောင်တုန်း", "Nyaungdon"),
      township("ပန်းတနော်", "Pantanaw"),
      township("ပြင်စလူ", "Pyinsalu"),
      township("ရွှေသောင်ယံ", "Shwe Thaung Yan"),
      township("သာပေါင်း", "Thabaung"),
      township("ဝါးခယ်မ", "Wakema"),
      township("ရေကြည်", "Yegyi"),
      township("ဇလွန်", "Zalun"),

    ],
  },
  {
    value: "နေပြည်တော် ပြည်ထောင်စုနယ်မြေ",
    label: "နေပြည်တော် ပြည်ထောင်စုနယ်မြေ (Naypyidaw)",
    townships: [
      township("ဇေယျာသီရိ", "Zeyathiri", [NAYPYIDAW_CITY]),
      township("ဥတ္တရသီရိ", "Ottarathiri", [NAYPYIDAW_CITY]),
      township("ပုဗ္ဗသီရိ", "Pobbathiri", [NAYPYIDAW_CITY]),
      township("ဒက္ခိဏသီရိ", "Dekkhinathiri", [NAYPYIDAW_CITY]),
      township("ဇမ္ဗူသီရိ", "Zabuthiri", [NAYPYIDAW_CITY]),
      township("တပ်ကုန်း", "Tatkon", [NAYPYIDAW_CITY]),
      township("ပျဉ်းမနား", "Pyinmana", [NAYPYIDAW_CITY]),
      township("လယ်ဝေး", "Lewe", [NAYPYIDAW_CITY]),
    ],
  },
];

export type AddressParts = {
  region: string;
  township: string;
  city: string;
  detail: string;
};

const REGION_VALUES = new Set(MYANMAR_REGIONS.map((r) => r.value));
const TOWNSHIP_BY_VALUE = new Map<string, MyanmarTownship>();
const TOWNSHIP_REGION = new Map<string, string>();
const CITY_VALUES = new Set<string>();

for (const region of MYANMAR_REGIONS) {
  for (const ts of region.townships) {
    if (!TOWNSHIP_BY_VALUE.has(ts.value)) {
      TOWNSHIP_BY_VALUE.set(ts.value, ts);
      TOWNSHIP_REGION.set(ts.value, region.value);
    }
    for (const c of ts.cities) CITY_VALUES.add(c.value);
  }
}

/** Townships for a region only. Empty region → no townships (pick region first). */
export function getTownshipsForRegion(region: string): MyanmarTownship[] {
  if (!region) return [];
  return MYANMAR_REGIONS.find((r) => r.value === region)?.townships ?? [];
}

/** Cities for a township only. Empty township → no cities (pick township first). */
export function getCitiesForTownship(township: string): NamedPlace[] {
  if (!township) return [];
  return TOWNSHIP_BY_VALUE.get(township)?.cities ?? [];
}

export function findRegionForTownship(township: string): string {
  return TOWNSHIP_REGION.get(township) ?? "";
}

export function emptyAddressParts(): AddressParts {
  return { region: "", township: "", city: "", detail: "" };
}

/** Join filled parts into one address sentence for the Address column. */
export function composeAddress(parts: AddressParts): string | null {
  const bits = [parts.region, parts.township, parts.city, parts.detail]
    .map((v) => v.trim())
    .filter(Boolean);
  return bits.length ? bits.join("၊ ") : null;
}

/**
 * Split a stored address sentence back into parts.
 * Matches known region / township / city tokens; leftover text becomes detail.
 */
export function parseAddress(address: string | null | undefined): AddressParts {
  const raw = (address ?? "").trim();
  if (!raw || raw === "-") return emptyAddressParts();

  const tokens = raw
    .split(/\s*[၊,]\s*/)
    .map((t) => t.trim())
    .filter(Boolean);

  const parts = emptyAddressParts();
  const leftover: string[] = [];

  for (const token of tokens) {
    if (!parts.region && REGION_VALUES.has(token)) {
      parts.region = token;
      continue;
    }
    if (!parts.township && TOWNSHIP_BY_VALUE.has(token)) {
      parts.township = token;
      continue;
    }
    if (!parts.city && CITY_VALUES.has(token)) {
      parts.city = token;
      continue;
    }
    leftover.push(token);
  }

  if (tokens.length === 1 && !parts.region && !parts.township && !parts.city) {
    const one = tokens[0];
    const sortedRegions = [...REGION_VALUES].sort((a, b) => b.length - a.length);
    for (const value of sortedRegions) {
      if (one === value) return { ...emptyAddressParts(), region: value };
      if (one.startsWith(value)) {
        return {
          ...emptyAddressParts(),
          region: value,
          detail: one.slice(value.length).replace(/^[\s၊,–-]+/, "").trim(),
        };
      }
    }
    const sortedTownships = [...TOWNSHIP_BY_VALUE.keys()].sort((a, b) => b.length - a.length);
    for (const value of sortedTownships) {
      if (one === value) return { ...emptyAddressParts(), township: value };
      if (one.startsWith(value)) {
        return {
          ...emptyAddressParts(),
          township: value,
          detail: one.slice(value.length).replace(/^[\s၊,–-]+/, "").trim(),
        };
      }
    }
    const sortedCities = [...CITY_VALUES].sort((a, b) => b.length - a.length);
    for (const value of sortedCities) {
      if (one === value) return { ...emptyAddressParts(), city: value };
      if (one.startsWith(value)) {
        return {
          ...emptyAddressParts(),
          city: value,
          detail: one.slice(value.length).replace(/^[\s၊,–-]+/, "").trim(),
        };
      }
    }
    return { ...emptyAddressParts(), detail: one };
  }

  parts.detail = leftover.join("၊ ");
  return parts;
}
