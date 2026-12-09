/** 分類圖標清單。一般圖標為 Google Material Symbols 名稱，格式為「名稱:中文」。 */

export interface IconOption {
  value: string;
  label: string;
}

export interface IconGroup {
  title: string;
  icons: IconOption[];
}

const group = (title: string, entries: string): IconGroup => ({
  title,
  icons: entries
    .trim()
    .split(/\s+/)
    .map((entry) => {
      const [value, label] = entry.split(":");
      return { value, label };
    }),
});

export const FLAG_GROUPS: IconGroup[] = [
  group(
    "國旗",
    `🇯🇵:日本 🇰🇷:韓國 🇹🇭:泰國 🇪🇺:歐盟 🇺🇸:美國 🇨🇳:中國 🇹🇼:台灣 🇬🇧:英國 🇫🇷:法國 🇩🇪:德國
     🇮🇹:義大利 🇪🇸:西班牙 🇨🇦:加拿大 🇦🇺:澳洲 🇸🇬:新加坡 🇲🇾:馬來西亞 🇻🇳:越南 🇮🇩:印尼 🇵🇭:菲律賓 🇮🇳:印度`
  ),
];

export const ICON_GROUPS: IconGroup[] = [
  group(
    "廚房餐具",
    `chef_hat:廚師帽 flatware:刀叉餐具 skillet:平底鍋 stockpot:湯鍋 cooking:烹飪鍋具 blender:果汁機 coffee_maker:咖啡機 kettle:熱水壺
     oven:烤箱 microwave:微波爐 oven_gen:家用烤箱 multicooker:多功能電鍋 rice_bowl:飯碗 soup_kitchen:湯品 dishwasher:洗碗機 dishwasher_gen:家用洗碗機
     kitchen:冰箱 countertops:流理台 water_bottle:水壺 water_bottle_large:大水壺 glass_cup:玻璃杯 coffee:咖啡杯 emoji_food_beverage:茶杯 local_drink:飲料杯
     takeout_dining:外帶餐盒 skillet_cooktop:爐具鍋子 range_hood:抽油煙機 outdoor_grill:烤肉架`
  ),
  group(
    "家具寢具",
    `high_chair:兒童餐椅 chair_umbrella:戶外休閒椅 home:居家 house:房屋 apartment:公寓 cottage:小屋 chair:沙發 chair_alt:椅子
     table_restaurant:餐桌 table_bar:高腳桌 desk:書桌 bed:床 single_bed:單人床 bedroom_parent:主臥室 bedroom_baby:嬰兒房 living:客廳
     dresser:衣櫃抽屜 shelves:層架 door_front:門 curtains:窗簾 blinds:百葉窗 roller_shades:捲簾 light:吊燈 lightbulb:燈泡
     table_lamp:桌燈 floor_lamp:立燈 wall_lamp:壁燈 fireplace:壁爐 deck:陽台桌椅 balcony:陽台 yard:庭院 crib:嬰兒床`
  ),
  group(
    "清潔收納",
    `cleaning_bucket:清潔水桶 cleaning_services:掃把清潔 mop:拖把 vacuum:吸塵器 local_laundry_service:洗衣機 laundry:洗衣 dry_cleaning:衣架乾洗 iron:熨斗
     delete:垃圾桶 recycling:回收 soap:肥皂 household_supplies:家庭清潔用品 sanitizer:消毒液 clean_hands:乾洗手 inventory_2:收納箱 package_2:紙箱
     box:盒子 luggage:行李箱 pest_control:除蟲 air_freshener:芳香劑`
  ),
  group(
    "衛浴盥洗",
    `shower:淋浴 bathtub:浴缸 bathroom:浴室 hot_tub:泡澡 wc:洗手間 dentistry:牙齒口腔 oral_disease:口腔護理 faucet:水龍頭
     water_drop:水滴 bath_outdoor:戶外泡湯 bath_private:湯屋`
  ),
  group(
    "服飾配件",
    `shoe_cleats:運動鞋 checkroom:衣架服飾 apparel:上衣 content_cut:剪刀裁縫 style:款式吊牌 steps:鞋子 footprint:腳印 eyeglasses:眼鏡
     diamond:鑽石飾品 watch:手錶 wallet:皮夾 umbrella:雨傘 beach_access:遮陽傘 backpack:後背包 work:手提包 shopping_bag:提袋
     health_and_beauty:美妝飾品 trolley:手推車 domino_mask:眼罩面具`
  ),
  group(
    "美妝保養",
    `spa:美容護膚 face:臉部 face_retouching_natural:妝容 self_improvement:放鬆身心 healing:OK繃 brush:刷具 palette:調色盤彩妝 fragrance:香水
     dermatology:皮膚保養 face_3:女性臉部`
  ),
  group(
    "母嬰兒童",
    `child_care:嬰兒 baby_changing_station:換尿布 stroller:嬰兒推車 child_friendly:娃娃車 pregnant_woman:孕婦 breastfeeding:哺乳 family_restroom:家庭 escalator_warning:親子
     child_hat:童帽 toys:玩具 smart_toy:機器人玩具 toys_fan:風車 extension:拼圖 toys_and_games:積木玩具 playground:溜滑梯 playground_2:遊樂設施
     attractions:摩天輪 casino:骰子桌遊 chess:西洋棋 sports_esports:遊戲手把 games:遊戲 celebration:派對彩帶 school:學校 local_library:閱讀
     raven:鳥`
  ),
  group(
    "食品飲料",
    `restaurant:餐廳 restaurant_menu:菜單 local_bar:調酒 wine_bar:紅酒 liquor:酒類 sports_bar:啤酒 nightlife:夜生活 local_pizza:披薩
     lunch_dining:漢堡 dinner_dining:晚餐 breakfast_dining:早餐 brunch_dining:早午餐 fastfood:速食 ramen_dining:拉麵 kebab_dining:串燒 set_meal:魚套餐
     bento:便當 tapas:小點心 bakery_dining:麵包可頌 cake:蛋糕 cookie:餅乾 icecream:冰淇淋 egg:雞蛋 egg_alt:荷包蛋
     nutrition:水果蘋果 grocery:生鮮雜貨 phishing:海鮮魚鉤`
  ),
  group(
    "文具辦公",
    `edit:鉛筆 edit_note:筆記 draw:繪圖 ink_pen:鋼筆 stylus:觸控筆 stylus_note:手寫筆記 ink_highlighter:螢光筆 ink_eraser:橡皮擦
     ink_marker:麥克筆 book:書本 book_2:書籍 menu_book:翻開的書 auto_stories:故事書 note_stack:便條紙 sticky_note_2:便利貼 calendar_month:月曆
     calculate:計算機 attach_file:迴紋針 push_pin:圖釘 straighten:尺 square_foot:三角尺 design_services:尺與筆 architecture:圓規 format_paint:油漆刷
     mail:信封 drafts:信件 folder:資料夾 description:文件 business_center:公事包 print:印表機 scanner:掃描器`
  ),
  group(
    "家電3C",
    `phone_iphone:智慧型手機 tablet:平板 laptop:筆電 tv:電視 headphones:耳機 earbuds:無線耳機 speaker:喇叭 radio:收音機
     camera:相機鏡頭 photo_camera:相機 videocam:攝影機 mouse:滑鼠 keyboard:鍵盤 memory:晶片 storage:儲存裝置 cable:線材
     power:插頭 outlet:插座 battery_full:電池 mode_fan:電風扇 air_purifier:空氣清淨機 heat_pump:冷暖設備 air:風 alarm:鬧鐘
     flashlight_on:手電筒 electrical_services:電線 scale:秤 monitor_weight:體重計 usb:隨身碟`
  ),
  group(
    "健康護理",
    `medication:藥品 pill:膠囊藥丸 medication_liquid:藥水 vaccines:針筒 thermometer:溫度計 masks:口罩 medical_services:醫藥箱 local_pharmacy:藥局
     health_and_safety:健康防護 stethoscope:聽診器 blood_pressure:血壓計 monitor_heart:心率 visibility:眼睛保健 ear_sound:聽力 accessible:輪椅 elderly:銀髮族
     sentiment_satisfied:笑臉`
  ),
  group(
    "寵物園藝",
    `pets:寵物 cruelty_free:兔子 sound_detection_dog_barking:狗 pet_supplies:寵物用品 emoji_nature:蜜蜂花朵 eco:葉子 potted_plant:盆栽 local_florist:花
     psychiatry:植物幼苗 grass:草 park:公園樹木 nature:樹 forest:森林 compost:堆肥 sprinkler:灑水器 agriculture:農作
     outdoor_garden:圍籬 water_ph:水質`
  ),
  group(
    "節慶禮品",
    `redeem:禮物 featured_seasonal_and_gifts:節慶禮品 favorite:愛心 festival:節慶帳篷 candle:蠟燭 ac_unit:雪花冬季 wb_sunny:太陽防曬 partly_cloudy_day:晴時多雲
     rainy:雨天 bedtime:月亮睡眠 music_note:音樂 piano:鋼琴 theater_comedy:戲劇面具 photo_frame:相框 heart_smile:微笑愛心 crown:皇冠`
  ),
  group(
    "運動戶外",
    `fitness_center:啞鈴健身 sports_gymnastics:體操 sports_soccer:足球 sports_basketball:籃球 sports_baseball:棒球 sports_volleyball:排球 sports_tennis:網球 sports_golf:高爾夫
     sports_martial_arts:武術 pool:游泳 directions_bike:自行車 pedal_bike:腳踏車 directions_run:跑步 skateboarding:滑板 roller_skating:溜冰鞋 downhill_skiing:滑雪
     hiking:登山 camping:露營 kayaking:獨木舟 surfing:衝浪 scuba_diving:潛水 explore:指南針 map:地圖`
  ),
  group(
    "汽車五金",
    `directions_car:汽車 two_wheeler:機車 electric_scooter:電動滑板車 local_gas_station:加油 car_repair:汽車維修 tire_repair:輪胎 build:扳手 construction:工具
     handyman:修繕工具 hardware:鐵鎚 home_repair_service:工具箱 plumbing:水管 carpenter:鋸子木工 key:鑰匙 lock:鎖頭 fire_extinguisher:滅火器`
  ),
  group(
    "購物商店",
    `shopping_cart:購物車 shopping_basket:購物籃 store:商店 storefront:店面 local_mall:購物中心 add_shopping_cart:加入購物車 remove_shopping_cart:移出購物車 shopping_cart_checkout:結帳
     point_of_sale:收銀機 receipt:收據 receipt_long:明細 credit_card:信用卡 account_balance_wallet:錢包 monetization_on:金錢 sell:價格標籤 loyalty:會員優惠
     inventory:庫存 local_shipping:貨車配送 delivery_dining:外送 flight:飛機空運 train:火車 directions_boat:海運 public:全球 language:語言
     translate:翻譯 support_agent:客服 headset_mic:客服耳機 call:電話`
  ),
  group(
    "推薦標示",
    `verified:認證 security:安全 shield:盾牌 gpp_good:品質保證 thumb_up:讚 recommend:推薦 star:星星 auto_awesome:閃亮
     workspace_premium:獎章 reviews:評論 feedback:意見 rate_review:撰寫評論 trending_up:上升 trending_down:下降 whatshot:熱門 local_fire_department:火焰熱銷
     bolt:快速 speed:速度 rocket_launch:火箭 notifications:通知 campaign:廣播 schedule:時鐘 update:更新`
  ),
  group(
    "介面符號",
    `category:分類 label:標籤 bookmark:書籤 tag:井字號 filter_list:篩選 sort:排序 view_list:清單 grid_view:方格
     view_module:模組 search:搜尋 find_in_page:頁內搜尋 zoom_in:放大 zoom_out:縮小 fullscreen:全螢幕 arrow_forward:向右 arrow_back:向左
     expand_more:展開 expand_less:收合 chevron_right:右箭頭 chevron_left:左箭頭 share:分享 link:連結 content_copy:複製 download:下載
     upload:上傳 cloud_upload:雲端上傳 cloud_download:雲端下載 sync:同步 refresh:重新整理 cached:循環 ring_volume:來電`
  ),
];
