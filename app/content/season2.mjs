// Квесты второго сезона (патч 26.12.2026), которых в третьей базе ещё нет. Пишем руками, своими словами.
// Появится квест с тем же номером в базе: своя запись молча уступит ей, отметки игрока останутся.
//   guide     строки как в базе: «- » пункт, «# » заголовок, «! » важное; ссылки {i:предмет}, {q:квест}, {m:карта}, {at:номер цели|слова}
//   goals     [русский, английский, { at: [[карта, x, y, z, «погрешность»]], maps, opt, any }]
//   open      что откроется: [покупки или бартера, предмет, торговец, уровень, сразу при принятии]
//   under     над кем стоит на дереве: квест или раздел; col место в строке, если у родителя их несколько
const JAEGER = "Лояльность: Егерь, 2 ур.";
const PORT = "Связь с гарнизоном порта по сюжету «Тур»";
const PEACE = ["Не нападать на бойцов ООН", "Do not attack UNTAR officers"];

/** Строки, которых нет в общем словаре наград и требований */
export const words = {
  [PORT]: "Contact with the port garrison in the “Tour” storyline",
  "Открывает переходы с Леса в «Конец пути»": "Unlocks the Woods transits to End of the Line",
  "Открывает «Конец пути» в выборе карты": "Unlocks End of the Line in the location selection",
  "Открывает барахолку в сезонном PvP": "Unlocks the Flea market in seasonal PvP",
};

const START = [189.7, -5.8, -224.8];
export const quests = [
  // ---------- Егерь: «На поводу» ----------
  {
    slug: "na-povodu-sorvannyy-othod", ru: "На поводу. Сорванный отход", en: "The Guiding Hand - Failed Retreat", giver: "Егерь", under: "Уровень лояльности - 2 (Егерь)", col: 1.5,
    req: [JAEGER, PORT], about: "Осмотреть переход на Лес и две казармы",
    goals: [
      ["Осмотреть переход на Лес на локации Резерв", "Investigate the Woods transit area on Reserve", { at: [["reserve", 216, -6.3, -202.4]] }],
      ["Осмотреть первую казарму охраны на локации Резерв", "Investigate the first guard barracks on Reserve", { at: [["reserve", ...START]] }],
      ["Осмотреть вторую казарму охраны на локации Резерв", "Investigate the second guard barracks on Reserve", { at: [["reserve", 194.8, -5.8, -203.6]] }],
    ],
    guide: ["{m:Резерв}, восточный угол базы у депо. Всё нужное рядом, но собирать за один рейд необязательно.", "- {at:1|Зона перехода на Лес}: просто зайдите в неё.", "- {at:2|Первая казарма} и {at:3|вторая казарма} стоят у депо, внутри достаточно пройтись."],
    guideEn: ["Everything is on Reserve, in the corner near the train depot. You do not have to do it in one raid.", "- Enter the Woods transit area.", "- Walk into both guard barracks next to it."],
    xp: 28000, money: "275 000 ₽", items: [["Хирургический набор CMS", 2]],
  },
  {
    slug: "na-povodu-tropy", ru: "На поводу. Тропы", en: "The Guiding Hand - Trails", giver: "Егерь", under: "На поводу. Сорванный отход",
    about: "Найти три записки у переходов между картами",
    goals: [
      ["Найти следы Поводыря у перехода между Маяком и Берегом", "Find traces of Povodyr at the transit between Lighthouse and Shoreline", { at: [["lighthouse", -338.4, 17.5, -165.5]] }],
      ["Найти следы Поводыря у перехода между Маяком и Лесом", "Find traces of Povodyr at the transit between Lighthouse and Woods", { at: [["woods", 496, -16.7, 348.3]] }],
      ["Найти следы Поводыря у перехода между Таможней и Резервом", "Find traces of Povodyr at the transit between Customs and Reserve", { at: [["customs", 650.6, 1.6, 124.9]] }],
    ],
    guide: ["На трёх картах у переходов лежат трупы с ножом, у каждого записка. Записку нужно не только забрать, но и прочитать.", "- {m:Маяк}, переход на Берег: {at:1|труп справа от бытовки}, {i:Записка о метке}.", "- {m:Лес}, переход на Маяк: {at:2|труп в лагере прямо на переходе}, {i:Записка о слепцах}.", "- {m:Таможня}, переход на Резерв: {at:3|труп справа от перехода, у дерева}, {i:Записка о Пути в ночи}.", "! Забрали и не прочитали? Записку можно открыть в справочнике."],
    guideEn: ["There is a body with a knife near each of the three transits. Take the note from it and read it.", "- Lighthouse, transit to Shoreline: the body is to the right of the cabin, Note about a mark.", "- Woods, transit to Lighthouse: the body lies in the camp right at the transit, Note about the blind ones.", "- Customs, transit to Reserve: the body is to the right of the transit, by a tree, Note about a path in the night.", "If you took a note without reading it, open it in the handbook."],
    xp: 28000, money: "275 000 ₽", items: [["Бутылка воды с фильтром Aquamari", 3], ["Водный фильтр", 2]],
  },
  {
    slug: "na-povodu-metka", ru: "На поводу. Метка", en: "The Guiding Hand - The Mark", giver: "Егерь", under: "На поводу. Тропы", col: 0,
    about: "Заложить три ножа убийцы",
    need: [["Нож убийцы", "Убийца", 3]], open: [["бартера", "Нож убийцы", "jaeger", 1, true]],
    goals: [
      ["Заложить Нож убийцы у мешков с песком рядом с выходом «Тропа через перевал» на локации Маяк", "Stash a Killer's knife at the sandbags near the Mountain Pass exit on Lighthouse", { at: [["lighthouse", -188.5, 41.3, -64.5, 12]] }],
      ["Заложить Нож убийцы у красного ящика рядом с выходом «Спуск со скалы» на локации Резерв", "Stash a Killer's knife at the red sand container near the Cliff Descent exit on Reserve", { at: [["reserve", -9.2, 20.9, 208.4, 12]] }],
      ["Заложить Нож убийцы у ёлки рядом с выходом «Тропа альпиниста» на локации Берег", "Stash a Killer's knife at the spruce tree next to the Climber's Trail exit on Shoreline", { at: [["shoreline", -214.3, -1, -361.8, 12]] }],
    ],
    guide: ["Нужен {i:Нож убийцы}, три штуки. Его можно выменять у Егеря первого уровня: {i:Штык-нож Изделие 6Х5} и два жетона одной стороны. Ещё нож бывает у Киллы и у свиты Кабана.", "- {m:Маяк}: {at:1|мешки с песком у «Тропы через перевал»}.", "- {m:Резерв}: {at:2|красный ящик у «Спуска со скалы»}.", "- {m:Берег}: {at:3|ёлка у «Тропы альпиниста»}.", "Это одно из трёх испытаний для {q:На поводу. В волчьей шкуре}."],
    guideEn: ["You need three Killer's knives. Jaeger LL1 trades them for a 6Kh5 bayonet and two dogtags of the same faction. Killa and Kaban's guards can also carry one.", "- Lighthouse: sandbags near the Mountain Pass exit.", "- Reserve: red sand container near the Cliff Descent exit.", "- Shoreline: spruce tree next to the Climber's Trail exit.", "This is one of the three trials for In Beast's Skin."],
    xp: 28000, money: "275 000 ₽", items: [["Самозарядная винтовка Токарева СВТ-40 7.62x54R", 2], ["Магазин на 10 патронов 7.62x54R для СВТ-40", 4], ["Пачка патронов 7.62x54мм R ЛПС гж (20 штук)", 4]],
  },
  {
    slug: "na-povodu-sleptsy", ru: "На поводу. Слепцы", en: "The Guiding Hand - Blind Ones", giver: "Егерь", under: "На поводу. Тропы", col: 1,
    about: "Убить двух ЧВК подряд и не умереть",
    goals: [["Устранить ЧВК и не умереть, локации Лес, Маяк или Резерв ×2", "Eliminate 2 PMC operatives without dying on Woods, Lighthouse, or Reserve", { maps: ["woods", "lighthouse", "reserve"] }]],
    guide: ["Убейте двух ЧВК на локациях {m:Лес}, {m:Маяк} или {m:Резерв}. Рейды могут быть разными, но смерть между убийствами сбрасывает счёт.", "Это одно из трёх испытаний для {q:На поводу. В волчьей шкуре}."],
    guideEn: ["Eliminate two PMCs on Woods, Lighthouse or Reserve. Dying in between resets the count.", "This is one of the three trials for In Beast's Skin."],
    xp: 28000, money: "275 000 ₽", items: [["Набор для ремонта оружия", 1], ["Набор для ремонта бронежилетов", 1]],
  },
  {
    slug: "na-povodu-hozyain-vo-tme", ru: "На поводу. Хозяин во тьме", en: "The Guiding Hand - Master of The Dark", giver: "Егерь", under: "На поводу. Тропы", col: 2,
    about: "По три убийства ночью на четырёх картах",
    goals: [["Лес", "Woods", "woods"], ["Развязка", "Interchange", "interchange"], ["Маяк", "Lighthouse", "lighthouse"], ["Таможня", "Customs", "customs"]].map(([ru, en, m]) => [`Устранить любые цели с 22:00 до 6:00 на локации ${ru} ×3`, `Eliminate any 3 targets between 22:00 and 06:00 on ${en}`, { maps: [m] }]),
    guide: ["По три любых цели на локациях {m:Лес}, {m:Развязка}, {m:Маяк} и {m:Таможня}. Время рейда должно быть с 22:00 до 6:00.", "Считаются и Дикие, и ЧВК. Прибор ночного видения сильно помогает.", "Это одно из трёх испытаний для {q:На поводу. В волчьей шкуре}."],
    guideEn: ["Eliminate three targets of any kind on Woods, Interchange, Lighthouse and Customs. Raid time must be between 22:00 and 06:00.", "Both Scavs and PMCs count. Night vision helps a lot.", "This is one of the three trials for In Beast's Skin."],
    xp: 28000, money: "275 000 ₽", items: [["Снайперская винтовка СВ-98 7.62x54R", 2], ["Магазин на 10 патронов 7.62x54R для СВ-98", 4], ["Пачка патронов 7.62x54мм R ЛПС гж (20 штук)", 4]],
  },
  {
    slug: "na-povodu-v-volchey-shkure", ru: "На поводу. В волчьей шкуре", en: "The Guiding Hand - In Beast's Skin", giver: "Егерь", under: "На поводу. Тропы", col: 3,
    about: "Пройти три испытания Поводыря",
    goals: [["Пройти все три испытания Поводыря", "Complete all three of Povodyr's trials", {}]],
    guide: ["Выполните три квеста:", "- {q:На поводу. Метка}", "- {q:На поводу. Слепцы}", "- {q:На поводу. Хозяин во тьме}", "После этого с локации {m:Лес} открываются переходы в «Конец пути». В группе хватит одного человека с открытым переходом."],
    guideEn: ["Complete three quests:", "- The Guiding Hand - The Mark", "- The Guiding Hand - Blind Ones", "- The Guiding Hand - Master of The Dark", "This unlocks the Woods transits to End of the Line. One person in the group with access is enough."],
    gift: ["Открывает переходы с Леса в «Конец пути»"],
  },
  {
    slug: "na-povodu-priglashenie", ru: "На поводу. Приглашение", en: "The Guiding Hand - Invitation", giver: "Егерь", under: "На поводу. В волчьей шкуре",
    about: "Попасть в «Конец пути» и найти Бориса",
    goals: [
      ["Перейти с Леса на локацию «Конец пути»", "Use the transit from Woods to End of the Line", { at: [["woods", -268.2, 8, -411.4], ["woods", -156.9, 52.8, -271.6]] }],
      ["Пройти по знакам и найти Бориса", "Follow the symbols and find Boris", { maps: ["end-of-the-line"] }],
      ["Найти последнюю запись Бориса", "Find Boris's last message", { maps: ["end-of-the-line"] }],
      ["Осмотреть место, где Поводырь держал пленных", "Investigate the place where Povodyr held his prisoners", { maps: ["end-of-the-line"], opt: true }],
      ["Осмотреть пыточную Поводыря", "Investigate Povodyr's torture room", { maps: ["end-of-the-line"], opt: true }],
      ["Найти отчёт Ростехнадзора о комплексе под горой", "Locate and obtain the Rostekhnadzor report on the facility beneath the mountain", { maps: ["end-of-the-line"] }],
      ["Найти карту тоннелей с прямым входом в бункер", "Locate and obtain a tunnel map providing direct access to the bunker", { maps: ["end-of-the-line"], opt: true }],
      ["Передать отчёт", "Hand over the report", {}],
      ["Найти внутренние данные TerraGroup о комплексе", "Locate and obtain the internal TerraGroup data on the facility", { maps: ["end-of-the-line"] }],
      ["Передать данные", "Hand over the data", {}],
    ],
    guide: [
      "На локации {m:Лес} есть два перехода в «Конец пути»: {at:1|в бункере под горой и на самой горе}.",
      "# Что забрать", "Почти всё лежит в рубке управления над большим ангаром с вагонами.",
      "- Данные TerraGroup: на картотеке справа от входа в рубку.", "- Отчёт Ростехнадзора: за перевёрнутым столом.", "- {i:Карта тоннелей}: на столе у окна.", "- {i:Последняя запись Бориса}: на поддонах в комнатке под рубкой, вход за зелёной цистерной.",
      "# Как выйти", "- На Лес: дальний край ангара, большая лестница, мимо погрузчика, на развилке направо и вверх до верхнего этажа. Там обычно ждут 2–4 противника.", "- «Затопленный подвал»: откачайте воду в рубке. С рюкзаком не выпустит.", "- «Маршрут Поводыря»: нужна {i:Схема Поводыря}.",
    ],
    guideEn: [
      "There are two transits on Woods: in the bunker under the mountain and on the mountain itself.",
      "# What to take", "Almost everything is in the control room above the large hangar with the railcars.",
      "- TerraGroup data: on the filing drawers to the right of the entrance.", "- Rostekhnadzor report: behind the flipped table.", "- Tunnel map: on the desk by the window.", "- Boris's final recording: on the pallets in the small room under the control room, behind the green tank.",
      "# How to leave", "- To Woods: far end of the hangar, the big staircase, past the forklift, right at the fork and up to the top floor. Expect 2–4 enemies there.", "- Flooded Basement: drain the water in the control room. No backpack allowed.", "- Povodyr's Path: you need Povodyr's map.",
    ],
    xp: 65000, money: "400 000 ₽", items: [["Аптечка Grizzly", 2], ["Полевой хирургический набор Surv12", 2]],
  },
  {
    slug: "na-povodu-tsena-nauchnyh-otkrytiy", ru: "На поводу. Цена научных открытий", en: "The Guiding Hand - Price of Scientific Discovery", giver: "Егерь", under: "На поводу. Приглашение", col: 1,
    about: "Найти записку учёного в медблоке",
    goals: [["Найти записку учёного на локации «Конец пути»", "Find the scientist's note on End of the Line", { maps: ["end-of-the-line"] }]],
    guide: ["Записка на трупе учёного за выбитым стеклом у операционной.", "Идите через вестибюль и комнату охраны, на развилке поверните налево. В этой части бункера мутнеет в глазах и мерещатся враги, вреда от этого нет."],
    guideEn: ["The note is on the scientist's body behind the broken glass near the operating room.", "Go through the lobby and the guard room, then turn left at the fork. Your vision blurs and you may see phantoms in this area, they are harmless."],
  },
  {
    slug: "porvat-povod", ru: "Порвать повод", giver: "Егерь", under: "Ключевые квесты (Егерь)", col: 0, about: "Найти Поводыря",
    guide: ["Поводырь ходит по жилому блоку на верхних этажах бункера. Дробовик, 990 здоровья, из них голова 120. Рядом последователи, у каждого 665 здоровья.", "! Квест новый: полного прохождения пока нет."],
    guideEn: ["Povodyr moves around the living quarters on the upper levels of the bunker. He has a shotgun and 990 health, 120 of it in the head. His followers have 665 health each.", "This quest is new, there is no full guide yet."],
  },
  {
    slug: "vhod-bez-stuka", ru: "Вход без стука", giver: "Егерь", under: "Порвать повод", about: "Забрать с босса карту для выхода",
    guide: ["С Поводыря падает {i:Схема Поводыря}, она нужна для выхода «Маршрут Поводыря».", "! Квест новый: полного прохождения пока нет."],
    guideEn: ["Povodyr drops Povodyr's map, which is required for the Povodyr's Path exit.", "This quest is new, there is no full guide yet."],
  },
  { slug: "nevidimaya-nit", ru: "Невидимая нить", giver: "Егерь", under: "Вход без стука", soon: true },
  { slug: "na-povodu-mertvaya-zemlya", ru: "На поводу. Мёртвая земля", giver: "Егерь", under: "Невидимая нить", soon: true },
  { slug: "na-povodu-posledniy-kozyr", ru: "На поводу. Последний козырь", giver: "Егерь", under: "Ключевые квесты (Егерь)", col: 1, soon: true },

  // ---------- После «Приглашения» ----------
  {
    slug: "uzlovaya-stantsiya", ru: "Узловая станция", en: "Junction Station", giver: "Барахольщик", under: "На поводу. Приглашение", col: 2,
    about: "Найти накладные узла NODE-3",
    goals: [["Найти накладные логистического узла NODE-3 на локации «Конец пути»", "Find the NODE-3 logistics hub invoices on End of the Line", { maps: ["end-of-the-line"] }], ["Передать накладные", "Hand over the invoices", {}]],
    guide: ["Накладные лежат на подножке тепловоза в нижнем ангаре, рядом с лестницей в лабораторный комплекс. Нет на месте: проверьте соседние, точек несколько.", "После сдачи «Конец пути» можно выбирать прямо в меню. На каждый вход уходит {i:Карта тоннелей}."],
    guideEn: ["The invoices are on the locomotive step in the lower hangar, next to the stairs to the research facility. There are several spawns, so check the nearby spots too.", "After this quest you can pick End of the Line in the menu. Each entry uses up a Tunnel map."],
    xp: 28000, money: "275 000 ₽", items: [["Рюкзак Группа 99 \"Т30\" (Черный)", 1]], gift: ["Открывает «Конец пути» в выборе карты"],
  },
  { slug: "spetsovka-novogo-pokoleniya", ru: "Спецовка нового поколения", en: "Next-Gen Gear", giver: "Барахольщик", under: "Узловая станция", soon: true },
  {
    slug: "strategicheskiy-rezerv-razvedka", ru: "Стратегический резерв. Разведка", en: "Strategic Reserve - Reconnaissance", giver: "Прапор", under: "На поводу. Приглашение", col: 3,
    about: "Найти карту тоннелей",
    goals: [["Найти Карту тоннелей", "Find a Tunnel map", { maps: ["end-of-the-line"] }]],
    guide: ["{i:Карта тоннелей} лежит в «Конце пути». Одно из мест: стол у окна в рубке управления над ангаром с вагонами."],
    guideEn: ["The Tunnel map is found on End of the Line. One of the spots is the desk by the window in the control room above the hangar with the railcars."],
  },
  {
    slug: "strategicheskiy-rezerv-bunker", ru: "Стратегический резерв. Бункер", en: "Strategic Reserve - Bunker", giver: "Прапор", under: "Стратегический резерв. Разведка",
    about: "Найти доклад в нижнем ангаре",
    goals: [["Найти доклад на локации «Конец пути»", "Find the report on End of the Line", { maps: ["end-of-the-line"] }]],
    guide: ["Доклад лежит на вышке в нижнем ангаре. Спуск слева от рубки управления, за бетонными воротами. Внизу поверните налево, за палеты."],
    guideEn: ["The report is on the tower in the lower hangar. The way down is to the left of the control room, behind the concrete gate. At the bottom turn left, behind the pallets."],
  },
  {
    slug: "strategicheskiy-rezerv-zachistka-perimetra", ru: "Стратегический резерв. Зачистка периметра", en: "Strategic Reserve - Perimeter Clearing", giver: "Прапор", under: "Стратегический резерв. Бункер",
    about: "Убить 10 ЧВК", goals: [["Устранить ЧВК на локации «Конец пути» ×10", "Eliminate 10 PMC operatives on End of the Line", { maps: ["end-of-the-line"] }]],
    guide: ["Убейте 10 ЧВК в «Конце пути». Все идут через ангар с вагонами и рубку управления, встретить их проще там."],
    guideEn: ["Eliminate 10 PMCs on End of the Line. Everyone passes through the hangar with the railcars and the control room, so look for them there."],
  },
  {
    slug: "podozritelnyy-anamnez", ru: "Подозрительный анамнез", en: "Suspicious Med History", giver: "Терапевт", under: "На поводу. Приглашение", col: 4,
    about: "Найти медкарты пациентов", goals: [["Найти медкарты пациентов на локации «Конец пути»", "Find the patient records on End of the Line", { maps: ["end-of-the-line"] }]],
    guide: ["{i:Медкарты пациентов с NODE-3} лежат в поликлинике на верхнем этаже. Мест шесть:", "- стол дежурного", "- кабинет с лабораторией", "- аптечный склад, две точки", "- палата", "- стул в кабинете"],
    guideEn: ["The patient records are in the clinic on the top floor. There are six spots:", "- the duty desk", "- the office with the laboratory", "- the pharmacy storage, two spots", "- the ward", "- a chair in the office"],
  },
  { slug: "risk-menedzhment", ru: "Риск-менеджмент", en: "Risk Management", giver: "Миротворец", under: "На поводу. Приглашение", col: 5, soon: true },

  // ---------- Прочие новые ----------
  {
    slug: "iz-etogo-biznesa-ne-uhodyat", ru: "Из этого бизнеса не уходят", giver: "Барахольщик", under: "Уровень лояльности - 2 (Барахольщик)", req: ["Лояльность: Барахольщик, 2 ур."],
    about: "Пометить два выхода, забрать кейс, убить 10 Диких",
    goals: [
      ["Пометить выход «Дорога на Таможню» на локации Берег", "Mark the Road to Customs exit on Shoreline", { at: [["shoreline", -859, -42, 0, 15]] }],
      ["Пометить выход «Трейлерный парк» на локации Таможня", "Mark the Trailer Park exit on Customs", { at: [["customs", -316, -2, -233, 15]] }],
      ["Найти кейс Барахольщика на локации Берег", "Find Ragman's case on Shoreline", { at: [["shoreline", 92.1, -47.4, 110.4]] }],
      ["Передать кейс Барахольщику", "Hand over the case to Ragman", {}],
      ["Устранить Диких в деревне на локации Берег ×10", "Eliminate 10 Scavs in the village on Shoreline", { maps: ["shoreline"] }],
    ],
    guide: ["- {m:Берег}: пометьте {at:1|выход «Дорога на Таможню»}.", "- {m:Таможня}: пометьте {at:2|угол трейлерного парка}.", "- Кейс лежит {at:3|в центральной комнате богатого коттеджа} на Берегу. Дверь открывает {i:Ключ от задней двери коттеджа}.", "- Диких убивайте в деревне на Берегу.", "! Сейчас у многих игроков убийства засчитываются не всегда: ни у санатория, ни у коттеджей на них рассчитывать не стоит."],
    guideEn: ["- Shoreline: mark the Road to Customs exit.", "- Customs: mark the corner of the trailer park.", "- The case is in the central room of the rich cottage on Shoreline. The door opens with the Cottage back door key.", "- Kill the Scavs in the village on Shoreline.", "Many players report that kills do not always count, so do not rely on the resort or the cottages."],
  },
  {
    slug: "provetrit-cherdak", ru: "Проветрить чердак", giver: "Прапор", under: "Ключевые квесты (Прапор)", about: "Убить фанатиков из ручного пулемёта",
    goals: [["Устранить фанатиков из ручного пулемёта", "Eliminate cultists with a light machine gun", { any: true }]],
    guide: ["Возьмите любой ручной пулемёт, например {i:Ручной пулемет РПК-16 5.45x39}, и ищите фанатиков.", "! Квест новый: полного прохождения пока нет."],
    guideEn: ["Take any light machine gun, for example an RPK-16, and look for cultists.", "This quest is new, there is no full guide yet."],
  },
  {
    slug: "opasnyy-prototip", ru: "Опасный прототип", giver: "Терапевт", under: "Ключевые квесты (Терапевт)", about: "Найти кейс в жилом отсеке Поводыря",
    goals: [["Найти кейс на локации «Конец пути»", "Find the case on End of the Line", { maps: ["end-of-the-line"] }]],
    guide: ["Кейс лежит где-то в жилом отсеке Поводыря, на верхних этажах бункера.", "! Квест новый: точного места пока нет."],
    guideEn: ["The case is somewhere in Povodyr's living quarters, on the upper levels of the bunker.", "This quest is new, the exact spot is not known yet."],
  },

  // ---------- Сезонный PvP: UNTAR Control ----------
  {
    slug: "mir-nachinaetsya-s-menya-untar-control", ru: "Мир начинается с меня", en: "Peace Begins with Me", season: true, giver: "Миротворец", under: "Ключевые квесты (Миротворец)", col: 0.5,
    about: "Убить пятерых Диких и не тронуть ООН",
    goals: [["Устранить Диких на локациях, где стоят войска ООН ×5", "Eliminate 5 Scavs on the locations controlled by UNTAR", { maps: ["customs", "ground-zero", "interchange", "lighthouse", "shoreline", "streets-of-tarkov", "woods"] }], [...PEACE, {}]],
    guide: ["Подходят {m:Таможня}, {m:Эпицентр}, {m:Развязка}, {m:Маяк}, {m:Берег}, {m:Улицы} и {m:Лес}.", "В начале квеста выдаётся {i:Рация UNTAR}. Носите её с собой: без неё любое убийство рядом с бойцами ООН делает вас врагом до конца рейда.", "! Бойцы ООН сперва предупреждают. Опустите оружие, не бегите и отойдите."],
    guideEn: ["Works on Customs, Ground Zero, Interchange, Lighthouse, Shoreline, Streets of Tarkov and Woods.", "You get an UNTAR radio at the start. Keep it on you: without it any kill near UNTAR soldiers makes you their enemy until the end of the raid.", "UNTAR soldiers warn you first. Lower your weapon, do not run, and step away."],
    start: [["Рация UNTAR", 1]], xp: 8000, money: "150 €", items: [["Штурмовая винтовка Colt M4A1 5.56x45", 1], ["Магазин Colt \"AR-15 STANAG\" на 30 патронов 5.56x45 для AR-15", 3], ["5.56x45мм M855", 120]],
  },
  {
    slug: "protyanut-kabel-untar-control", ru: "Протянуть кабель", en: "Lay the Cable", season: true, giver: "Миротворец", under: "Мир начинается с меня",
    about: "Заложить электронику в четырёх местах",
    goals: [
      ["Заложить электронику или элемент питания на столах у «Урала» возле перехода на Таможню на локации Развязка", "Stash any Electronics or Energy elements item at the tables near the Ural truck at the Customs transit on Interchange", { at: [["interchange", 285.6, 22, 420.7]] }],
      ["Заложить электронику или элемент питания на складе лагеря ООН на локации Развязка", "Stash any Electronics or Energy elements item in the storage area of the UNTAR camp on Interchange", { at: [["interchange", -141.1, 22.4, 244.6]] }],
      ["Заложить электронику или элемент питания у выхода «Блокпост ООН» на локации Таможня", "Stash any Electronics or Energy elements item at the UN Checkpoint exit on Customs", { at: [["customs", -305, 2.2, -70.2]] }],
      ["Заложить электронику или элемент питания в бытовке пункта наблюдения ООН на локации Таможня", "Stash any Electronics or Energy elements item in the shack at the UNTAR observation post on Customs", { at: [["customs", 502.8, 16, 91.8]] }],
      [...PEACE, {}],
    ],
    guide: ["Возьмите четыре любые вещи из разделов «Электроника» или «Элементы питания», хватит самых дешёвых.", "# Развязка", "- {at:1|Столы у «Урала»} рядом с переходом на Таможню.", "- {at:2|Склад лагеря ООН} к югу от торгового центра.", "# Таможня", "- {at:3|Бытовка у выхода «Блокпост ООН»}, бывший «Перекрёсток».", "- {at:4|Бытовка пункта наблюдения} на холме над новой заправкой.", "! Нападёте на бойца ООН: квест провалится и начнётся заново."],
    guideEn: ["Bring any four items from the Electronics or Energy elements categories, the cheapest ones will do.", "# Interchange", "- The tables near the Ural truck, by the Customs transit.", "- The storage area of the UNTAR camp south of the mall.", "# Customs", "- The shack at the UN Checkpoint exit, formerly Crossroads.", "- The shack at the observation post on the hill above the new gas station.", "Attacking UNTAR soldiers fails the quest and restarts it."],
    xp: 13000, money: "750 €", items: [["Бутылка виски Dan Jackiel", 2], ["Аптечка Salewa First Aid Kit", 2]],
  },
  {
    slug: "vy-ushli-s-marshruta-untar-control", ru: "Вы ушли с маршрута", en: "Rerouting...", season: true, giver: "Миротворец", under: "Протянуть кабель",
    about: "Найти разведданные ООН и убить 10 целей",
    goals: [
      ["Найти разведданные мобильной группы ООН на локации Лес", "Locate and obtain the UNTAR mobile unit's intelligence reports on Woods", { at: [["woods", 205.5, 20.5, -705.3]] }],
      ["Передать разведданные", "Hand over the reports", {}],
      ["Устранить любые цели на локации Лес ×10", "Eliminate any 10 targets on Woods", { maps: ["woods"] }],
      [...PEACE, {}],
    ],
    guide: ["{m:Лес}: документы лежат {at:1|у машины ООН возле бункера Диких}. Ищите под колесом, где рассыпаны патроны, или на переднем сиденье соседней машины.", "Там же, на Лесу, убейте 10 любых целей, кроме бойцов ООН.", "После сдачи у Лыжника появляется обмен: {i:Ювелирная цепочка} и {i:Золотое кольцо с черепом}, взамен {i:Ключ от Блокировщика ООН}."],
    guideEn: ["Woods: the documents are at the UN vehicle near the Scav Bunker. Look under the wheel next to the scattered rounds or on the front seat of the other car.", "Then eliminate any 10 targets on Woods except UNTAR soldiers.", "After that Skier trades a chainlet and a gold skull ring for the UN Door blocker key."],
    xp: 14000, money: "1 050 €", items: [["Ручная граната M67", 5], ["Дымовая граната M18 (Зеленый)", 3], ["Портфель с документами (Сезон 2)", 1]], open: [["бартера", "Ключ от Блокировщика ООН", "skier"]],
  },
  {
    slug: "obezglavit-gidru-untar-control", ru: "Обезглавить гидру", en: "Decapitate the Hydra", season: true, giver: "Миротворец", under: "Вы ушли с маршрута", col: 0, coop: "Можно выполнить совместно",
    about: "Убить трёх боссов",
    goals: [["Найти и устранить любых боссов ×3", "Locate and neutralize any 3 Bosses", { any: true }]],
    guide: ["Подходят любые боссы на любых картах, троица Отступников тоже считается. Квест можно делать вместе с группой."],
    guideEn: ["Any boss on any location counts, including the Goons. The quest can be done co-op."],
    xp: 35000, money: "1 200 €", items: [["Бронежилет Interceptor OTV (UCP)", 2]], open: [["покупки", "Индивидуальная тактическая аптечка AFAK", "peacemaker", 1], ["покупки", "Полевой хирургический набор Surv12", "peacemaker", 1]],
  },
  {
    slug: "polnaya-otchyotnost-untar-control", ru: "Полная отчётность", en: "Full Disclosure", season: true, giver: "Миротворец", under: "Обезглавить гидру",
    about: "Сдать снаряжение, найденное в рейде",
    goals: [["оружие", "weapons"], ["бронежилеты", "body armors"], ["рюкзаки", "backpacks"], ["разгрузки", "chest rigs or plate carriers"], ["маски", "face masks"]].map(([ru, en]) => [`Найти в рейде и передать ${ru} ×10`, `Find 10 ${en} in raid and hand them over`, { any: true }]),
    guide: ["Всё должно быть найдено в рейде. Снаряжение бойцов ООН не принимают.", "Проще всего собирать с Диких: оружие, разгрузки и маски есть почти у каждого."],
    guideEn: ["Everything must be found in raid. UNTAR gear is not accepted.", "Scavs are the easiest source: almost every one of them has a weapon, a rig and a mask."],
    xp: 35000, money: "1 893 €", items: [["Ключ-карта доступа в TerraGroup Labs", 2]], open: [["покупки", "Штурмовая винтовка GIAT FAMAS G2 5.56x45", "peacemaker", 2], ["покупки", "Регенеративный препарат Пропитал", "peacemaker", 1]],
  },
  {
    slug: "zashli-i-vyshli-untar-control", ru: "Зашли и вышли", en: "In and Out", season: true, giver: "Лыжник", under: "Вы ушли с маршрута", col: 1,
    about: "Оставить ключи в бункере Резерва",
    need: [["Ключ РБ-ПСП1", "РБ-ПСП1", 1], ["Ключ РБ-ПСВ1", "РБ-ПСВ1", 1]],
    goals: [
      ["Спрятать ключ РБ-ПСП1 или РБ-ПСП2 в шкафчиках между складами ПСП на локации Резерв", "Stash an RB-PSP1 or RB-PSP2 key in the lockers between the PSP warehouses on Reserve", { at: [["reserve", 89.1, -11.1, -110.3]] }],
      ["Спрятать ключ РБ-ПСВ1 или РБ-ПСВ2 в жёлтом погрузчике у склада ПСВ-2 на локации Резерв", "Stash an RB-PSV1 or RB-PSV2 key in the yellow forklift near the PSV2 warehouse on Reserve", { at: [["reserve", 55.6, -11.1, -116.8]] }],
      ["Выжить и выйти через «Выход в сторону Леса» на локации Резерв", "Survive and extract from Reserve through the Exit to Woods", { at: [["reserve", 36.5, -6, -221.6]] }],
    ],
    guide: ["Возьмите два ключа: {i:Ключ РБ-ПСП1} или {i:Ключ РБ-ПСП2} и {i:Ключ РБ-ПСВ1} или {i:Ключ РБ-ПСВ2}. Обратно вы их не получите.", "- {at:1|Шкафчики между складами ПСП}.", "- {at:2|Жёлтый погрузчик у склада ПСВ-2}.", "- Выходите только через {at:3|«Выход в сторону Леса»}."],
    guideEn: ["Bring two keys: RB-PSP1 or RB-PSP2, and RB-PSV1 or RB-PSV2. You will not get them back.", "- The lockers between the PSP warehouses.", "- The yellow forklift near the PSV2 warehouse.", "- Leave only through the Exit to Woods."],
    xp: 35000, money: "280 000 ₽", items: [["Бронежилет HighCom \"Trooper TFO\" (MultiCam)", 2]],
  },
  {
    slug: "peredel-rynka-untar-control", ru: "Передел рынка", en: "Reshaping the Market", season: true, giver: "Миротворец", under: "Ключевые квесты (Миротворец)", col: 2,
    about: "Общее задание: сдать топливо", need: [["Экспедиционная топливная канистра", "Топливо", 1]],
    goals: [["Передать полную канистру топлива, экспедиционную или металлическую", "Hand over a full Expeditionary or Metal fuel tank", {}]],
    guide: ["Общее задание для всех игроков сезона. Первая отметка: 8 000 000 литров, после неё открывается барахолка.", "- {i:Экспедиционная топливная канистра} даёт 3 литра.", "- {i:Металлическая топливная канистра} даёт 5 литров.", "Канистра должна быть полной. Для своей награды хватит одной любой."],
    guideEn: ["A community goal for everyone playing the season. The first milestone is 8,000,000 liters, it opens the Flea market.", "- An Expeditionary fuel tank gives 3 liters.", "- A Metal fuel tank gives 5 liters.", "The tank must be full. One of either is enough for your own reward."],
    gift: ["Открывает барахолку в сезонном PvP"],
  },
];
