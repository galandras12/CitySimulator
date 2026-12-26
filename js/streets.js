'use strict';
/* Utcanevek. Az egymást folytató, azonos jellegű útszakaszok egy utcát alkotnak; minden utca egyedi nevet kap,
   és azt bővítéskor, visszavonáskor és mentésben is megtartja. */
const Streets = (() => {
  const { DIRS, state, hash } = City;
  const NAMES = {
    // az első 20 név sorrendje kötött: a régebbi városok utcái ezekből kapták a nevüket
    hu: {
      names: ['Kossuth Lajos', 'Petőfi Sándor', 'Rákóczi', 'Ady Endre', 'Jókai Mór', 'Széchenyi', 'Arany János', 'Deák Ferenc',
        'Bartók Béla', 'József Attila', 'Árpád', 'Dózsa György', 'Akácfa', 'Hársfa', 'Tölgyfa', 'Liliom', 'Vörösmarty', 'Kölcsey', 'Zrínyi', 'Bem József',
        'Kodály Zoltán', 'Mikszáth Kálmán', 'Móricz Zsigmond', 'Radnóti Miklós', 'Babits Mihály', 'Kosztolányi Dezső', 'Móra Ferenc', 'Gárdonyi Géza', 'Tompa Mihály', 'Katona József',
        'Madách Imre', 'Csokonai', 'Berzsenyi Dániel', 'Kazinczy', 'Batthyány', 'Bethlen Gábor', 'Hunyadi János', 'Mátyás király', 'Szent István', 'Szent László',
        'Béla király', 'Bocskai', 'Klapka György', 'Damjanich János', 'Görgey Artúr', 'Eötvös Loránd', 'Semmelweis', 'Bolyai János', 'Jedlik Ányos', 'Puskás Tivadar',
        'Munkácsy Mihály', 'Csontváry', 'Erkel Ferenc', 'Liszt Ferenc', 'Lehár Ferenc', 'Kálmán Imre', 'Ybl Miklós', 'Baross Gábor', 'Wesselényi', 'Táncsics Mihály',
        'Gesztenye', 'Nyírfa', 'Fűzfa', 'Diófa', 'Cseresznye', 'Almafa', 'Mandula', 'Szilva', 'Barack', 'Som',
        'Rózsa', 'Tulipán', 'Ibolya', 'Orgona', 'Szegfű', 'Nefelejcs', 'Pipacs', 'Kamilla', 'Levendula', 'Jázmin',
        'Fecske', 'Gólya', 'Pacsirta', 'Rigó', 'Galamb', 'Sólyom', 'Szarvas', 'Őz', 'Mókus', 'Nyúl',
        'Malom', 'Templom', 'Iskola', 'Vasút', 'Kert', 'Szőlő', 'Forrás', 'Patak', 'Híd', 'Part',
        'Napsugár', 'Hajnal', 'Csillag', 'Hold', 'Szivárvány', 'Béke', 'Szabadság', 'Honvéd', 'Vadász', 'Halász',
        'Kovács', 'Takács', 'Fazekas', 'Molnár', 'Pásztor', 'Erdő', 'Mező', 'Domb', 'Völgy', 'Kút',
        // 1.5: a sorrend itt is kötött, a mentések sorszámmal hivatkoznak a nevekre
        'Vajda János', 'Reviczky Gyula', 'Juhász Gyula', 'Tóth Árpád', 'Karinthy Frigyes', 'Örkény István', 'Németh László', 'Tamási Áron', 'Szabó Lőrinc', 'Illyés Gyula', 'Weöres Sándor', 'Pilinszky János', 'Nagy László', 'Krúdy Gyula', 'Bródy Sándor', 'Herczeg Ferenc', 'Fekete István', 'Benedek Elek', 'Szabó Magda', 'Kaffka Margit',
        'Balassi Bálint', 'Janus Pannonius', 'Bessenyei György', 'Kármán József', 'Fazekas Mihály', 'Kisfaludy Károly', 'Kisfaludy Sándor', 'Bajza József', 'Garay János', 'Czuczor Gergely', 'Kemény Zsigmond', 'Eötvös József', 'Gyulai Pál', 'Toldi Miklós', 'Lúdas Matyi', 'János vitéz', 'Kinizsi Pál', 'Dobó István', 'Dugovics Titusz', 'Szondi György',
        'Thököly Imre', 'Báthory István', 'Károlyi Mihály', 'Andrássy Gyula', 'Klauzál Gábor', 'Szemere Bertalan', 'Perczel Mór', 'Guyon Richárd', 'Leiningen', 'Aulich Lajos', 'Kiss Ernő', 'Nagysándor József', 'Dessewffy', 'Lázár Vilmos', 'Schweidel József', 'Török Ignác', 'Vécsey Károly', 'Lahner György', 'Knézich Károly', 'Pöltenberg Ernő',
        'Bánki Donát', 'Kandó Kálmán', 'Mechwart András', 'Ganz Ábrahám', 'Zsigmondy Vilmos', 'Bay Zoltán', 'Szent-Györgyi Albert', 'Békésy György', 'Gábor Dénes', 'Neumann János', 'Kármán Tódor', 'Wigner Jenő', 'Szilárd Leó', 'Teller Ede', 'Hevesy György', 'Zemplén Géza', 'Than Károly', 'Irinyi János', 'Segner János', 'Hell Miksa',
        'Kitaibel Pál', 'Herman Ottó', 'Lóczy Lajos', 'Cholnoky Jenő', 'Xántus János', 'Vámbéry Ármin', 'Kőrösi Csoma Sándor', 'Almásy László', 'Teleki Sámuel', 'Benyovszky Móric', 'Reguly Antal', 'Jendrassik György', 'Asbóth Oszkár', 'Bíró László', 'Galamb József', 'Csonka János', 'Korányi Sándor', 'Markusovszky Lajos', 'Balassa János', 'Batthyány-Strattmann László',
        'Rippl-Rónai József', 'Szinyei Merse Pál', 'Paál László', 'Székely Bertalan', 'Lotz Károly', 'Than Mór', 'Benczúr Gyula', 'Madarász Viktor', 'Hollósy Simon', 'Ferenczy Károly', 'Derkovits Gyula', 'Egry József', 'Barcsay Jenő', 'Vaszary János', 'Kernstok Károly', 'Fadrusz János', 'Izsó Miklós', 'Stróbl Alajos', 'Medgyessy Ferenc', 'Kovács Margit',
        'Lechner Ödön', 'Steindl Imre', 'Schulek Frigyes', 'Alpár Ignác', 'Hild József', 'Pollack Mihály', 'Kós Károly', 'Hauszmann Alajos', 'Medgyaszay István', 'Feszl Frigyes', 'Dohnányi Ernő', 'Weiner Leó', 'Egressy Béni', 'Lavotta János', 'Bihari János', 'Hubay Jenő', 'Goldmark Károly', 'Mosonyi Mihály', 'Blaha Lujza', 'Déryné',
        'Jászai Mari', 'Latabár Kálmán', 'Kabos Gyula', 'Karády Katalin', 'Csortos Gyula', 'Honthy Hanna', 'Kellér Dezső', 'Hajós Alfréd', 'Papp László', 'Puskás Ferenc', 'Bozsik József', 'Kocsis Sándor', 'Hidegkuti Nándor', 'Kárpáti Rudolf', 'Gerevich Aladár', 'Balczó András', 'Szent Erzsébet', 'Szent Margit', 'Szent Imre', 'Szent Gellért',
        'Nagy Lajos király', 'Károly Róbert', 'Könyves Kálmán', 'Géza fejedelem', 'Álmos vezér', 'Koppány', 'Lehel vezér', 'Botond', 'Huba', 'Töhötöm', 'Előd', 'Ond', 'Kond', 'Tas vezér', 'Csaba vezér', 'Emese', 'Réka', 'Gellérthegy', 'Zsigmond király', 'Mária királynő',
        'Hársalja', 'Juharfa', 'Jegenye', 'Platán', 'Kőrisfa', 'Bükkfa', 'Éger', 'Fenyő', 'Borostyán', 'Galagonya', 'Kökény', 'Csipkebogyó', 'Mogyoró', 'Naspolya', 'Körtefa', 'Meggyfa', 'Birsalma', 'Eperfa', 'Málna', 'Ribizli',
        'Áfonya', 'Szeder', 'Bodza', 'Berkenye', 'Hóvirág', 'Kikerics', 'Gyöngyvirág', 'Margaréta', 'Napraforgó', 'Búzavirág', 'Árvácska', 'Dália', 'Muskátli', 'Petúnia', 'Viola', 'Nárcisz', 'Jácint', 'Krókusz', 'Hortenzia', 'Kankalin',
        'Rezeda', 'Pitypang', 'Menta', 'Zsálya', 'Rozmaring', 'Kakukkfű', 'Bazsalikom', 'Páfrány', 'Nádas', 'Sás', 'Harkály', 'Cinege', 'Vörösbegy', 'Fülemüle', 'Kakukk', 'Bagoly', 'Sas', 'Vércse', 'Kócsag', 'Gém',
        'Hattyú', 'Vadkacsa', 'Fácán', 'Fogoly', 'Fürj', 'Búbos banka', 'Gerle', 'Csalogány', 'Seregély', 'Varjú', 'Róka', 'Borz', 'Vidra', 'Hiúz', 'Farkas', 'Medve', 'Sün', 'Hód', 'Csikó', 'Bárány',
        'Méhész', 'Szitakötő', 'Pillangó', 'Tücsök', 'Katica', 'Ponty', 'Pisztráng', 'Harcsa', 'Csuka', 'Teknős', 'Asztalos', 'Ács', 'Kádár', 'Bognár', 'Szűcs', 'Tímár', 'Szabó', 'Cipész', 'Kalapos', 'Pék',
        'Hentes', 'Kőműves', 'Üveges', 'Ötvös', 'Lakatos', 'Nyomdász', 'Könyvkötő', 'Szövő', 'Kötélverő', 'Gombkötő', 'Juhász', 'Gulyás', 'Csikós', 'Kanász', 'Kertész', 'Vincellér', 'Révész', 'Hajós', 'Matróz', 'Bányász',
        'Kohász', 'Téglagyár', 'Cukorgyár', 'Fonó', 'Hengermalom', 'Vásártér', 'Piac', 'Kaszárnya', 'Laktanya', 'Posta', 'Városháza', 'Kórház', 'Patika', 'Fürdő', 'Strand', 'Színház', 'Zene', 'Könyvtár', 'Múzeum', 'Óvoda',
        'Kápolna', 'Kolostor', 'Harang', 'Torony', 'Vár', 'Bástya', 'Kapu', 'Sánc', 'Várkert', 'Sétány', 'Liget', 'Ligetszél', 'Rét', 'Tarló', 'Legelő', 'Puszta', 'Tanya', 'Major', 'Csárda', 'Kocsis',
        'Hegyalja', 'Hegytető', 'Sziklás', 'Barlang', 'Szurdok', 'Kilátó', 'Völgyalja', 'Lanka', 'Dűlő', 'Kavics', 'Homok', 'Agyag', 'Kőbánya', 'Mészégető', 'Láp', 'Mocsár', 'Tó', 'Sziget', 'Zátony', 'Kikötő',
        'Rév', 'Gát', 'Zsilip', 'Vízmű', 'Csatorna', 'Kanális', 'Duna', 'Tisza', 'Dráva', 'Maros', 'Körös', 'Szamos', 'Rába', 'Zagyva', 'Ipoly', 'Sajó', 'Hernád', 'Bodrog', 'Balaton', 'Velencei',
        'Bakony', 'Mátra', 'Bükk', 'Mecsek', 'Vértes', 'Gerecse', 'Pilis', 'Börzsöny', 'Cserhát', 'Zemplén', 'Kékestető', 'Hortobágy', 'Badacsony', 'Tihany', 'Tokaj', 'Eger', 'Pécs', 'Szeged', 'Debrecen', 'Győr',
        'Sopron', 'Kőszeg', 'Szombathely', 'Veszprém', 'Esztergom', 'Visegrád', 'Vác', 'Kecskemét', 'Szolnok', 'Miskolc', 'Tavasz', 'Nyár', 'Ősz', 'Tél', 'Március 15.', 'Május', 'Június', 'Szeptember', 'Október', 'Aranyeső',
        'Alkony', 'Harmat', 'Zápor', 'Zivatar', 'Szellő', 'Felhő', 'Villám', 'Hópehely', 'Jégvirág', 'Dér', 'Napfény', 'Holdfény', 'Esthajnal', 'Göncöl', 'Fiastyúk', 'Üstökös', 'Merkúr', 'Vénusz', 'Jupiter', 'Szaturnusz',
        'Barátság', 'Remény', 'Egyetértés', 'Összefogás', 'Haladás', 'Jövő', 'Hűség', 'Becsület', 'Boldogság', 'Szorgalom', 'Diák', 'Ifjúság', 'Sport', 'Vitorlás', 'Kerékpár', 'Vándor', 'Turista', 'Tábor', 'Cserkész', 'Gyermek'],
      suffix: { street: 'utca', side: 'utca', big: 'út', main: 'út', multilane: 'körút' },
      number: (n, suffix) => `${n}. ${suffix}`,
    },
    en: {
      names: ['Church', 'Station', 'Victoria', 'Baker', 'Mill', 'Park', 'King’s', 'Queen’s', 'Albert', 'Windsor',
        'Oak', 'Elm', 'Willow', 'Chestnut', 'Orchard', 'Meadow', 'Nelson', 'Wellington', 'Chapel', 'Kingsway',
        'High', 'Bridge', 'River', 'Market', 'School', 'Garden', 'Forest', 'Hill', 'Valley', 'Spring',
        'Maple', 'Birch', 'Beech', 'Ash', 'Cedar', 'Hazel', 'Holly', 'Rowan', 'Poplar', 'Sycamore',
        'Rose', 'Lily', 'Violet', 'Primrose', 'Lavender', 'Jasmine', 'Heather', 'Ivy', 'Bluebell', 'Clover',
        'Churchill', 'Shakespeare', 'Dickens', 'Newton', 'Darwin', 'Byron', 'Milton', 'Tennyson', 'Wordsworth', 'Austen',
        'Cromwell', 'Marlborough', 'Trafalgar', 'Waterloo', 'York', 'Lancaster', 'Cambridge', 'Oxford', 'Bristol', 'Durham',
        'Kent', 'Devon', 'Cornwall', 'Essex', 'Sussex', 'Norfolk', 'Suffolk', 'Somerset', 'Dorset', 'Chester',
        'Swan', 'Robin', 'Falcon', 'Heron', 'Kingfisher', 'Nightingale', 'Fox', 'Badger', 'Deer', 'Squirrel',
        'Abbey', 'Priory', 'Manor', 'Castle', 'Tower', 'Grange', 'Cooper’s', 'Miller’s', 'Fisher’s', 'Weaver’s',
        'North', 'South', 'East', 'West', 'Union', 'Crown', 'George', 'Edward', 'Charlotte', 'Regent',
        'Brook', 'Lake', 'Stone', 'Hawthorn', 'Juniper', 'Sunny', 'Harbour', 'Quarry', 'Barn', 'Well',
        // 1.5: a sorrend itt is kötött, a mentések sorszámmal hivatkoznak a nevekre
        'Park View', 'Mount Pleasant', 'Broad', 'Long', 'Short', 'Upper', 'Lower', 'Middle', 'Green', 'New', 'Old Mill', 'Old School', 'Old Church', 'Water', 'Bath', 'Bank', 'Bell', 'Bow', 'Bread', 'Butcher’s',
        'Baxter', 'Carter', 'Chandler’s', 'Coopersmith', 'Draper’s', 'Dyer’s', 'Farrier’s', 'Fletcher’s', 'Forge', 'Foundry', 'Glover’s', 'Goldsmith', 'Hunter’s', 'Mason’s', 'Merchant', 'Potter’s', 'Saddler’s', 'Shepherd’s', 'Smithy', 'Tanner’s',
        'Thatcher’s', 'Tinker’s', 'Turner’s', 'Wheelwright', 'Woodman’s', 'Ferryman’s', 'Gardener’s', 'Piper’s', 'Drover’s', 'Tailor’s', 'Alder', 'Aspen', 'Larch', 'Lime Tree', 'Linden', 'Pine', 'Spruce', 'Yew Tree', 'Walnut', 'Cherry Tree',
        'Apple Tree', 'Pear Tree', 'Plum Tree', 'Mulberry', 'Blackthorn', 'Bramble', 'Broom', 'Fern', 'Gorse', 'Laurel', 'Magnolia', 'Myrtle', 'Osier', 'Elder', 'Acorn', 'Conifer', 'Copse', 'Coppice', 'Greenwood', 'Woodland',
        'Bilberry', 'Blackberry', 'Cranberry', 'Elderberry', 'Gooseberry', 'Raspberry', 'Strawberry', 'Damson', 'Quince', 'Medlar', 'Acacia', 'Almond', 'Anemone', 'Aster', 'Azalea', 'Begonia', 'Buttercup', 'Camellia', 'Campion', 'Carnation',
        'Celandine', 'Cornflower', 'Cowslip', 'Crocus', 'Cyclamen', 'Daffodil', 'Dahlia', 'Daisy', 'Foxglove', 'Freesia', 'Gentian', 'Geranium', 'Honeysuckle', 'Hyacinth', 'Iris', 'Larkspur', 'Lilac', 'Lupin', 'Marigold', 'Orchid',
        'Pansy', 'Peony', 'Periwinkle', 'Petunia', 'Poppy', 'Snowdrop', 'Speedwell', 'Sunflower', 'Sweetbriar', 'Tansy', 'Teasel', 'Thistle', 'Tulip', 'Verbena', 'Wisteria', 'Yarrow', 'Rosemary', 'Sage', 'Thyme', 'Marjoram',
        'Blackbird', 'Bullfinch', 'Buzzard', 'Chaffinch', 'Cormorant', 'Crane', 'Cuckoo', 'Curlew', 'Dove', 'Eagle', 'Fieldfare', 'Finch', 'Goldfinch', 'Goshawk', 'Grebe', 'Grouse', 'Gull', 'Harrier', 'Hawk', 'Jay',
        'Kestrel', 'Kite', 'Lapwing', 'Lark', 'Linnet', 'Magpie', 'Mallard', 'Martin', 'Merlin', 'Osprey', 'Owl', 'Partridge', 'Peacock', 'Pheasant', 'Plover', 'Puffin', 'Raven', 'Redwing', 'Rook', 'Sandpiper',
        'Skylark', 'Snipe', 'Sparrow', 'Starling', 'Swallow', 'Swift', 'Teal', 'Thrush', 'Wagtail', 'Warbler', 'Woodpecker', 'Wren', 'Beaver', 'Hare', 'Hedgehog', 'Otter', 'Stag', 'Fawn', 'Lamb', 'Bull',
        'Pony', 'Trout', 'Salmon', 'Pike', 'Butterfly', 'Dragonfly', 'Honeybee', 'Ladybird', 'Cricket', 'Moorhen', 'Brunel', 'Stephenson', 'Telford', 'Watt', 'Faraday', 'Boyle', 'Halley', 'Hooke', 'Jenner', 'Lister',
        'Fleming', 'Turing', 'Lovelace', 'Babbage', 'Rutherford', 'Maxwell', 'Kelvin', 'Davy', 'Priestley', 'Cavendish', 'Wren’s', 'Nash', 'Inigo Jones', 'Hawksmoor', 'Chippendale', 'Wedgwood', 'Gainsborough', 'Constable', 'Hogarth', 'Reynolds',
        'Blake', 'Burns', 'Keats', 'Shelley', 'Coleridge', 'Kipling', 'Hardy', 'Brontë', 'Eliot', 'Chaucer', 'Spenser', 'Marlowe', 'Dryden', 'Pope', 'Swift’s', 'Defoe', 'Fielding', 'Thackeray', 'Trollope', 'Wilde',
        'Elgar', 'Handel', 'Purcell', 'Holst', 'Britten', 'Sullivan', 'Garrick', 'Chaplin', 'Nightingale’s', 'Cavell', 'Fry', 'Pankhurst', 'Wilberforce', 'Livingstone', 'Shackleton', 'Scott', 'Cook', 'Drake', 'Raleigh', 'Frobisher',
        'Balfour', 'Gladstone', 'Disraeli', 'Palmerston', 'Peel', 'Pitt', 'Walpole', 'Grosvenor', 'Portland', 'Bedford', 'Russell', 'Clarendon', 'Devonshire', 'Northumberland', 'Warwick', 'Salisbury', 'Beaufort', 'Somerville', 'Montague', 'Percy',
        'Alexandra', 'Adelaide', 'Beatrice', 'Caroline', 'Margaret', 'Matilda', 'Eleanor', 'Elizabeth', 'Henry', 'James', 'William', 'Charles', 'Arthur', 'Alfred', 'Harold', 'Edmund', 'St John’s', 'St Mary’s', 'St Peter’s', 'St Paul’s',
        'St George’s', 'St Andrew’s', 'St James’s', 'St Michael’s', 'St Thomas’s', 'St Margaret’s', 'St Anne’s', 'St Nicholas', 'All Saints', 'Trinity', 'Bishop’s', 'Canon', 'Dean', 'Friar’s', 'Monk’s', 'Minster', 'Cathedral', 'Cloister', 'Rectory', 'Vicarage',
        'Almshouse', 'College', 'University', 'Library', 'Museum', 'Theatre', 'Town Hall', 'Guildhall', 'Court', 'Castle View', 'Barrack', 'Armoury', 'Cannon', 'Archer’s', 'Knight’s', 'Prince’s', 'Princess', 'Duke', 'Duchess', 'Earl',
        'Baron', 'Empress', 'Royal', 'Jubilee', 'Coronation', 'Commonwealth', 'Liberty', 'Unity', 'Alliance', 'Concord', 'Progress', 'Railway', 'Canal', 'Lock', 'Wharf', 'Quay', 'Dock', 'Ferry', 'Anchor', 'Mariner’s',
        'Lighthouse', 'Beacon', 'Cliff', 'Beach', 'Shore', 'Bay', 'Cove', 'Creek', 'Island', 'Lagoon', 'Marsh', 'Fen', 'Moor', 'Heath', 'Common', 'Down', 'Vale', 'Glen', 'Dale', 'Ridge',
        'Summit', 'Hillside', 'Valley View', 'Rock', 'Cavern', 'Pebble', 'Sandy', 'Clay Pit', 'Chalk Pit', 'Gravel', 'Lime Kiln', 'Brickfield', 'Windmill', 'Watermill', 'Granary', 'Farm', 'Farmhouse', 'Dairy', 'Paddock', 'Pasture',
        'Haymarket', 'Corn Market', 'Cattle Market', 'Wool', 'Silk', 'Cotton', 'Linen', 'Copper', 'Silver', 'Golden', 'Spa', 'Fountain', 'Pump', 'Reservoir', 'Weir', 'Ford', 'Pond', 'Mere', 'Cascade', 'Rainbow',
        'Sunrise', 'Sunset', 'Morning', 'Evening', 'Midsummer', 'Winter', 'Autumn', 'Summer', 'May', 'April', 'Avon', 'Severn', 'Thames', 'Trent', 'Mersey', 'Tyne', 'Tees', 'Tamar', 'Derwent', 'Wye',
        'Berkshire', 'Cheshire', 'Cumbria', 'Derby', 'Gloucester', 'Hampshire', 'Hereford', 'Hertford', 'Leicester', 'Lincoln', 'Northampton', 'Nottingham', 'Rutland', 'Shropshire', 'Stafford', 'Surrey', 'Wiltshire', 'Worcester', 'Exeter', 'Plymouth'],
      suffix: { street: 'Close', side: 'Lane', big: 'Street', main: 'Road', multilane: 'Avenue' },
      number: (n, suffix) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'} ${suffix}`,
    },
  };
  const MOTORWAY = 100000;                 // ettől a sorszámtól autópálya (M1, M2, …)
  const book = () => NAMES[state.streetLang] || NAMES.hu;

  let ids = new Map();                     // él -> utca sorszáma; a lebontott élekét is őrzi, így visszavonáskor visszakapja
  let chains = [], mark = null;

  // Az utak változását jelzi; más szerkesztés után nem kell újraszámolni.
  function signature() {
    let a = state.roads.size, b = 0;
    for (const [key, type] of state.roads) {
      const v = Math.imul(key * 8 + City.ROAD_KEYS.indexOf(type) + 1, 2654435761);
      a = (a + v) | 0;
      b ^= v ^ (v >>> 13);
    }
    return `${a},${b},${state.streetLang},${City.W}`;
  }

  // Láncokba fűzi az éleket: csomópontonként a legkevésbé megtörő, azonos jellegű pár folytatja egymást.
  function build() {
    const W = City.W, suffix = book().suffix, keys = [...state.roads.keys()], at = new Map(), parent = keys.map((_, n) => n);
    const kind = keys.map(k => { const t = state.roads.get(k); return t === 'highway' ? 'M' : suffix[t]; });
    const add = (node, n, dir) => { const list = at.get(node); if (list) list.push([n, dir]); else at.set(node, [[n, dir]]); };
    keys.forEach((key, n) => {
      const i = key >> 2, d = key & 3, [dx, dy] = DIRS[d];
      add(i, n, d);
      add(i + dx + dy * W, n, d + 4);
    });
    const root = n => { while (parent[n] !== n) n = parent[n] = parent[parent[n]]; return n; };
    for (const arms of at.values()) {
      if (arms.length < 2) continue;
      const used = new Set();
      for (const bend of [0, 1]) for (let a = 0; a < arms.length; a++) for (let b = a + 1; b < arms.length; b++) {
        const [n, p] = arms[a], [m, q] = arms[b];
        if (used.has(n) || used.has(m) || kind[n] !== kind[m]) continue;
        const turn = Math.abs(((p - q + 8) % 8) - 4);        // 0: egyenesen tovább, 1: 45 fokos törés
        if (turn !== bend) continue;
        used.add(n); used.add(m);
        parent[root(n)] = root(m);
      }
    }
    const groups = new Map();
    keys.forEach((key, n) => { const r = root(n), g = groups.get(r); if (g) g.keys.push(key); else groups.set(r, { kind: kind[n], keys: [key] }); });
    return [...groups.values()].sort((a, b) => b.keys.length - a.keys.length || a.keys[0] - b.keys[0]);
  }

  const top = counts => { let best = null, n = 0; for (const [k, v] of counts) if (v > n) { best = k; n = v; } return best; };

  // A korábbi (1.4 és régebbi) kiosztás: a leghosszabb egyenes rész helyéből számolt név.
  function legacy(chain) {
    const W = City.W, counts = new Map();
    for (const key of chain.keys) {
      const x = (key >> 2) % W, y = (key >> 2) / W | 0, d = key & 3, line = [y, x - y, x, x + y][d] * 4 + d;
      counts.set(line, (counts.get(line) || 0) + 1);
    }
    const v = top(counts), d = ((v % 4) + 4) % 4, line = (v - d) / 4;
    return chain.kind === 'M' ? MOTORWAY + Math.floor(hash(line, 9) * 7) : Math.floor(hash(line, d + 11) * 20);
  }

  function update() {
    const now = signature();
    if (now === mark) return;
    mark = now;
    chains = build();
    const taken = new Set(), fresh = [];
    for (const c of chains) {
      const votes = new Map();
      for (const k of c.keys) { const id = ids.get(k); if (id !== undefined && id >= MOTORWAY === (c.kind === 'M') && !taken.has(id)) votes.set(id, (votes.get(id) || 0) + 1); }
      c.id = top(votes);
      if (c.id === null) fresh.push(c); else taken.add(c.id);
    }
    // lehetőleg olyan nevet kap, amelyet lebontott (visszavonható) utca sem viselt
    const remembered = fresh.length ? new Set(ids.values()) : null, count = book().names.length;
    for (const c of fresh) {
      const free = n => !taken.has(n) && !remembered.has(n);
      let id = legacy(c);
      if (!free(id)) {
        const motorway = c.kind === 'M', from = motorway ? MOTORWAY : 0;
        const start = motorway ? 0 : Math.floor(hash(c.keys[0], 12) * count);
        const search = ok => { for (let n = 0; n < count; n++) { const k = from + (start + n) % count; if (ok(k)) return k; } return null; };
        id = search(free) ?? search(n => !taken.has(n));
        if (id === null) for (id = from + count; taken.has(id); id++);
      }
      c.id = id;
      taken.add(id);
    }
    for (const c of chains) for (const k of c.keys) ids.set(k, c.id);
  }

  function nameOf(key) {
    update();
    const id = ids.get(key), type = state.roads.get(key), { names, suffix, number } = book();
    if (id === undefined || !type) return '';
    if (id >= MOTORWAY) return 'M' + (id - MOTORWAY + 1);
    return id < names.length ? `${names[id]} ${suffix[type]}` : number(id - names.length + 1, suffix[type]);
  }

  return {
    update, nameOf,
    idOf: key => { update(); return ids.get(key); },
    // mentéshez elég utcánként egy él és a sorszám
    save: () => { update(); return chains.map(c => [c.keys[0], c.id]); },
    restore(list) {
      ids = new Map();
      mark = null;
      for (const [key, id] of Array.isArray(list) ? list.filter(Array.isArray) : [])
        if (state.roads.has(key) && Number.isInteger(id) && id >= 0 && id < 2 * MOTORWAY) ids.set(key, id);
    },
  };
})();
