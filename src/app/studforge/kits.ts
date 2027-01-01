// Kits shown on the homepage. The pictures are content-addressed files from the
// published asset release; scripts/studforge/home.test.mjs checks both against it.
export const assets = 'https://studforge-assets.tony-e40.workers.dev/studforge/v1/cards/';
export type FeaturedKit = { id: string; name: string; pieces: number; steps: number; card: string };
export const featured: FeaturedKit[] = [
  { id: '75895-1', name: '1974 Porsche 911 Turbo 3.0', pieces: 177, steps: 65, card: '113c3f36368aed2da6f785aad3024736beb4267276d725b5fe7ed84cfb0c5235' },
  { id: '31066-1', name: 'Space Shuttle Explorer', pieces: 174, steps: 26, card: '6bd3380a63bb70da688e56ea887b6ca6e8b1ec245030ad9ce4b6ad4b30c6d1dc' },
  { id: '6059-1', name: 'Knight’s Stronghold', pieces: 256, steps: 44, card: '90b2e4265159977724f08cb8e71d6d96209ba4da9b5722bc4bd5698364b6e59e' },
  { id: '4208-1', name: '4 x 4 Fire Truck', pieces: 248, steps: 88, card: '5a6d8ba6e9a41a4bbb10f645581f4869349ced78a5d6ff7017d4fa8381003227' },
  { id: '5770-1', name: 'Lighthouse Island', pieces: 514, steps: 60, card: 'efec07c6eeb09654d17cca07ad7205961b7c3c5ab8dca1e8cbc104c797a256f2' },
  { id: '6989-1', name: 'Mega Core Magnetizer', pieces: 538, steps: 58, card: '909cf55b80501ae8126f0b09f0fd8d1f698cbcd68178eb82469d5bd88d832c52' },
];
