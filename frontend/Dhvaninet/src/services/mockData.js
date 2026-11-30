export const INITIAL_HISTORY = [
  { id: 1, name: "forest-morning.wav", bird: "Mountain Chickadee", conf: 91, time: "2 min ago" },
  { id: 2, name: "backyard-birds.mp3", bird: "American Robin", conf: 78, time: "18 min ago" },
  { id: 3, name: "lakeside-dawn.wav", bird: "Dark-eyed Junco", conf: 85, time: "1 hr ago" },
  { id: 4, name: "park-recording.mp3", bird: "Steller's Jay", conf: 72, time: "3 hr ago" },
  { id: 5, name: "meadow-song.wav", bird: "Yellow Warbler", conf: 88, time: "Yesterday" },
];

// Rich species metadata for Birder's Journal cards
export const SPECIES_INFO_MAP = {
  "Rose-ringed Parakeet": {
    sci_name: "Psittacula krameri",
    thumbnail: "https://images.unsplash.com/photo-1552728089-57bdde30beb3?w=600&auto=format&fit=crop&q=80",
    habitat: "Urban gardens, woodlands, farmland canopies",
    status: "Least Concern (LC)",
    diet: "Seeds, berries, figs, cereal grains",
    call_type: "Kee-ak screech"
  },
  "Barn Swallow": {
    sci_name: "Hirundo rustica",
    thumbnail: "https://images.unsplash.com/photo-1579273166152-d725a4e2b755?w=600&auto=format&fit=crop&q=80",
    habitat: "Open country, wetlands, bridges, farmland",
    status: "Least Concern (LC)",
    diet: "Flying insects captured on the wing",
    call_type: "Twitter-warble"
  },
  "Common Myna": {
    sci_name: "Acridotheres tristis",
    thumbnail: "https://images.unsplash.com/photo-1548767797-d8c844163c4c?w=600&auto=format&fit=crop&q=80",
    habitat: "Cultivated lands, residential lawns, city parks",
    status: "Least Concern (LC)",
    diet: "Omnivorous: insects, fruits, human food scraps",
    call_type: "Chattering croak & whistle"
  },
  "Indian Pond Heron": {
    sci_name: "Ardeola grayii",
    thumbnail: "https://images.unsplash.com/photo-1612024782955-49fae79e42bb?w=600&auto=format&fit=crop&q=80",
    habitat: "Lake shores, marshy shallows, flooded paddy fields",
    status: "Least Concern (LC)",
    diet: "Small fish, frogs, aquatic insects",
    call_type: "Harsh waak-waak alarm"
  },
  "Black Kite": {
    sci_name: "Milvus migrans",
    thumbnail: "https://images.unsplash.com/photo-1549608276-5786777e6587?w=600&auto=format&fit=crop&q=80",
    habitat: "Urban skies, river basins, waste processing sites",
    status: "Least Concern (LC)",
    diet: "Small rodents, carrion, insects",
    call_type: "High-pitched whinny"
  },
  "Red-whiskered Bulbul": {
    sci_name: "Pycnonotus jocosus",
    thumbnail: "https://images.unsplash.com/photo-1574063413132-355dbfd83e25?w=600&auto=format&fit=crop&q=80",
    habitat: "Light forest, hedgerows, suburban flowering shrubs",
    status: "Least Concern (LC)",
    diet: "Nectar, small berries, caterpillars",
    call_type: "Loud musical petigrew whistle"
  },
  "Asian Koel": {
    sci_name: "Eudynamys scolopaceus",
    thumbnail: "https://images.unsplash.com/photo-1520637736862-4d192d192f15?w=600&auto=format&fit=crop&q=80",
    habitat: "Dense fruiting tree canopies, suburban gardens",
    status: "Least Concern (LC)",
    diet: "Wild figs, papaya, mulberries",
    call_type: "Flute-like koo-ooo call"
  },
  "Spotted Owlet": {
    sci_name: "Athene brama",
    thumbnail: "https://images.unsplash.com/photo-1543549790-8b5f4a028cfb?w=600&auto=format&fit=crop&q=80",
    habitat: "Tree hollows, abandoned structures, nocturnal groves",
    status: "Least Concern (LC)",
    diet: "Beetles, locusts, small mice",
    call_type: "Harsh screeching chirurr"
  }
};

// Realistic sample field detections to populate the Dashboard & Birder's Journal
export const DEMO_FIELD_RECORDINGS = [
  {
    id: "demo-1",
    name: "cubbon-park-dawn.wav",
    bird: "Rose-ringed Parakeet",
    sci_name: "Psittacula krameri",
    conf: 94,
    time: "2026-11-30T06:45:00Z", // Dawn Chorus
    lat: 12.9762,
    lng: 77.5929,
    locName: "Cubbon Park, Bengaluru"
  },
  {
    id: "demo-2",
    name: "hebbal-lake-wetlands.wav",
    bird: "Indian Pond Heron",
    sci_name: "Ardeola grayii",
    conf: 91,
    time: "2026-11-30T07:15:00Z", // Dawn Chorus
    lat: 13.0450,
    lng: 77.5910,
    locName: "Hebbal Lake Sanctuary"
  },
  {
    id: "demo-3",
    name: "balcony-morning-roost.mp3",
    bird: "Red-whiskered Bulbul",
    sci_name: "Pycnonotus jocosus",
    conf: 88,
    time: "2026-11-29T08:30:00Z", // Morning
    lat: 12.9352,
    lng: 77.6245,
    locName: "Koramangala Canopy"
  },
  {
    id: "demo-4",
    name: "lalbagh-canopy-echo.wav",
    bird: "Asian Koel",
    sci_name: "Eudynamys scolopaceus",
    conf: 96,
    time: "2026-11-29T10:15:00Z", // Morning
    lat: 12.9507,
    lng: 77.5848,
    locName: "Lalbagh Botanical Gardens"
  },
  {
    id: "demo-5",
    name: "ulsoor-lake-aerial.wav",
    bird: "Barn Swallow",
    sci_name: "Hirundo rustica",
    conf: 87,
    time: "2026-11-28T13:40:00Z", // Midday
    lat: 12.9822,
    lng: 77.6186,
    locName: "Ulsoor Lake Waterway"
  },
  {
    id: "demo-6",
    name: "sanctuary-thermal-soar.wav",
    bird: "Black Kite",
    sci_name: "Milvus migrans",
    conf: 92,
    time: "2026-11-28T15:20:00Z", // Midday
    lat: 12.9600,
    lng: 77.6000,
    locName: "Central Bengaluru Overlook"
  },
  {
    id: "demo-7",
    name: "park-dusk-chirps.mp3",
    bird: "Common Myna",
    sci_name: "Acridotheres tristis",
    conf: 84,
    time: "2026-11-27T18:10:00Z", // Dusk
    lat: 12.9716,
    lng: 77.5946,
    locName: "MG Road Park Roost"
  },
  {
    id: "demo-8",
    name: "night-grove-hollow.wav",
    bird: "Spotted Owlet",
    sci_name: "Athene brama",
    conf: 93,
    time: "2026-11-26T21:45:00Z", // Night
    lat: 12.9900,
    lng: 77.5700,
    locName: "Sankey Tank Forested Trail"
  },
  {
    id: "demo-9",
    name: "cubbon-canopy-chatter.wav",
    bird: "Rose-ringed Parakeet",
    sci_name: "Psittacula krameri",
    conf: 95,
    time: "2026-11-25T07:20:00Z", // Dawn Chorus
    lat: 12.9762,
    lng: 77.5929,
    locName: "Cubbon Park, Bengaluru"
  },
  {
    id: "demo-10",
    name: "backyard-hedge-song.mp3",
    bird: "Red-whiskered Bulbul",
    sci_name: "Pycnonotus jocosus",
    conf: 89,
    time: "2026-11-24T08:05:00Z",
    lat: 12.9352,
    lng: 77.6245,
    locName: "Koramangala Canopy"
  }
];

export const DEMO_PREDICTIONS = {
  top: [
    {
      name: "Mountain Chickadee",
      code: "mouchi",
      confidence: 0.91,
      call_type: "Chick-a-dee call",
      reasoning: "Matched spectral peaks in the 4-6kHz range typical of Chickadee alarm calls. High similarity to Prototype #42.",
      prototype: 42,
      matched_region: [0.3, 0.6],
    },
    {
      name: "Yellow-rumped Warbler",
      code: "yerwar",
      confidence: 0.73,
      call_type: "Contact call",
      reasoning: "Rising frequency modulation matches early morning foraging vocalizations. Secondary match with Prototype #12.",
      prototype: 12,
      matched_region: [0.1, 0.4],
    },
    {
      name: "American Robin",
      code: "amerob",
      confidence: 0.54,
      call_type: "Song",
      reasoning: "Complex melodic sequence detected, but signal-to-noise ratio is low. Matches Prototype #7.",
      prototype: 7,
      matched_region: [0.5, 0.9],
    },
  ],
  duration: "4.8s",
  spectrogram_url: null,
};

export const DASHBOARD_STATS = {
  totalDetections: 1248,
  uniqueSpecies: 42,
  avgConfidence: 84,
  biodiversityScore: 7.2,
  monthlyActivity: {
    labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    datasets: [{
      label: 'Detections',
      data: [120, 190, 300, 450, 400, 520],
      borderColor: '#10a37f',
      backgroundColor: 'rgba(16, 163, 127, 0.1)',
      fill: true,
      tension: 0.4
    }]
  },
  recentDetections: [
    { id: 101, species: "Mountain Chickadee", location: "Sector 7, Forest", time: "12:30 PM", conf: 94 },
    { id: 102, species: "American Robin", location: "Main Park", time: "11:15 AM", conf: 82 },
    { id: 103, species: "Dark-eyed Junco", location: "North Ridge", time: "10:45 AM", conf: 88 },
  ]
};
