export const INITIAL_HISTORY = [
  { id: 1, name: "forest-morning.wav", bird: "Mountain Chickadee", conf: 91, time: "2 min ago" },
  { id: 2, name: "backyard-birds.mp3", bird: "American Robin", conf: 78, time: "18 min ago" },
  { id: 3, name: "lakeside-dawn.wav", bird: "Dark-eyed Junco", conf: 85, time: "1 hr ago" },
  { id: 4, name: "park-recording.mp3", bird: "Steller's Jay", conf: 72, time: "3 hr ago" },
  { id: 5, name: "meadow-song.wav", bird: "Yellow Warbler", conf: 88, time: "Yesterday" },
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
