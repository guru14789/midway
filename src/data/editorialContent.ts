export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface MeetupGuideArticle {
  slug: string;
  category: string;
  title: string;
  summary: string;
  readTime: string;
  publishedDate: string;
  updatedDate: string;
  takeaways: string[];
  sections: GuideSection[];
}

export interface FaqEntry {
  question: string;
  answer: string;
}

export const METHODOLOGY_PILLARS = [
  {
    number: '01',
    title: 'Travel-time balance over straight-line distance',
    body: 'A straight line on a map ignores rivers, one-way arterial roads, expressways, and peak-hour bottlenecks. Midway starts near the geographic centroid, identifies real nearby neighborhoods and transit hubs, and compares actual road or public transport travel times for every person.',
  },
  {
    number: '02',
    title: 'Practical meeting hubs with real venues',
    body: 'Dropping a pin halfway between two suburbs often lands on an industrial corridor or residential side street. Midway ranks populated commercial areas and transit-connected junctions so everyone arrives somewhere safe, accessible, and surrounded by cafes, restaurants, parks, and activities.',
  },
  {
    number: '03',
    title: 'Fairness scoring for 2 to 6 people',
    body: 'When three or more friends meet from different corners of a city, minimizing total travel time alone can still leave one person commuting twice as long as everyone else. Our fairness ranking balances average commute time alongside the maximum travel-time gap between the fastest and slowest attendee.',
  },
] as const;

export const MEETUP_GUIDES: MeetupGuideArticle[] = [
  {
    slug: 'why-geographic-midpoints-fail',
    category: 'Commute Fairness',
    title: 'Why the Geographic Halfway Point Is Usually Unfair (and How Travel-Time Midpoints Fix It)',
    summary:
      'Straight-line midpoints frequently give one friend a 15-minute glide down a ring road and another a 45-minute crawl through city traffic. Here is how travel-time midpoints solve asymmetric urban commutes.',
    readTime: '5 min read',
    publishedDate: 'March 2026',
    updatedDate: 'December 2026',
    takeaways: [
      'Two locations 10 km apart can have a 3x difference in travel time depending on highway access and transit lines.',
      'Shifting a meeting point just 1.5 to 2.5 km toward a metro interchange often cuts total group travel time by 20–35%.',
      'Always evaluate both the average commute and the largest gap between the shortest and longest trip.',
    ],
    sections: [
      {
        heading: 'The hidden trap of straight-line geometry',
        paragraphs: [
          'When two friends open a map and eyeball the middle between their neighborhoods, they naturally pick the geometric center—the point equidistant in kilometers from both pins. On paper it feels impartial. In an actual city, it is almost always lopsided.',
          'Urban road networks are never symmetrical. One friend may live two minutes from an arterial flyover or direct metro line, while the other has to cross a railway level crossing, navigate narrow feeder streets, or make two bus transfers. Equal kilometers routinely turn into a 15-minute trip for one person and a 45-minute trek for the other.',
        ],
      },
      {
        heading: 'What happens when a midpoint lands in a dead zone',
        paragraphs: [
          'Even when two commuters spend roughly the same minutes reaching the exact geographic center, that coordinate rarely coincides with a pleasant place to spend an evening. Straight-line centroids frequently fall on residential blocks, highway medians, lakes, campuses, or office parks that close after 6 PM.',
          'Once the group starts hunting for a nearby cafe with parking or an open restaurant, they end up driving another 15 minutes anyway—usually drifting back toward whichever neighborhood has more dining options and undoing the whole effort to meet fairly.',
        ],
      },
      {
        heading: 'How travel-time fairness scoring works in practice',
        paragraphs: [
          'A practical midpoint planner treats the geographic centroid only as a starting clue, not the final answer. Instead, it samples accessible hubs around that center—busy high streets, transit junctions, and dining districts—and measures the real travel duration from each participant’s origin.',
          'Midway evaluates each candidate hub using two numbers: the average travel time across the group and the maximum difference between the fastest and slowest arrival. A hub where two friends travel 24 minutes and 26 minutes (a 2-minute gap) ranks meaningfully higher than a hub where one travels 12 minutes and the other travels 34 minutes, even though both share a similar average.',
        ],
        bullets: [
          'Average travel time keeps the overall outing convenient so nobody spends their whole evening in transit.',
          'Maximum travel-time difference ensures no single friend silently absorbs the hardest commute every weekend.',
          'Transit-hub proximity adds a practical advantage when at least one person is relying on metro, rail, or bus corridors.',
        ],
      },
      {
        heading: 'When to intentionally shift away from the exact time center',
        paragraphs: [
          'Sometimes strict parity is not the only priority. If one friend is bringing young children, carrying heavy gear, or arriving straight from an airport or late shift, adjusting the chosen hub one step closer to them is a thoughtful gesture. Comparing three ranked candidate neighborhoods side by side makes that trade-off transparent instead of guesswork.',
          'Before locking in a spot, check return-trip conditions too. A neighborhood that is easy to enter at 6 PM can be hard to exit on public transit after 10 PM, so picking a well-lit commercial hub with reliable late-evening transport keeps both halves of the meetup smooth.',
        ],
      },
    ],
  },
  {
    slug: 'planning-group-meetups-3-to-6-friends',
    category: 'Group Planning',
    title: 'Planning a Group Meetup for 3 to 6 Friends Across Different Neighborhoods',
    summary:
      'Coordinating a catch-up across half a dozen starting points turns group chats into endless polls. Use this practical framework to handle mixed cars, bikes, and public transport smoothly.',
    readTime: '6 min read',
    publishedDate: 'April 2026',
    updatedDate: 'December 2026',
    takeaways: [
      'Set individual travel modes first—a friend on the metro has very different reachability than a friend on a two-wheeler.',
      'Anchor large groups around transit-connected districts with multiple backup venues within a 500-meter walk.',
      'Share one final venue link with live directions so nobody arrives at the wrong branch of a chain restaurant.',
    ],
    sections: [
      {
        heading: 'Why 3+ person meetups stall in group chats',
        paragraphs: [
          'With two people, picking a meeting point is a quick back-and-forth. With four, five, or six friends scattered across north, south, east, and west suburbs, the conversation breaks down fast. Everyone suggests their own familiar neighborhood, nobody wants to sound inflexible, and plans either fizzle out or default to the same restaurant every time.',
          'The fastest way to break the deadlock is to replace vague suggestions with real commute numbers. When everyone can see that a central hub takes 20 to 28 minutes for every single person, the decision becomes collaborative rather than a debate.',
        ],
      },
      {
        heading: 'Handling mixed travel modes fairly',
        paragraphs: [
          'In most friend groups, not everyone travels the same way. Two people might drive a car, one rides a scooter, and two depend on metro or bus lines. If you calculate a midpoint assuming everyone drives, the chosen hub might sit near a highway exit with zero pedestrian access or transit connections.',
          'Midway lets you assign a separate travel mode to each participant before calculating. That immediately surfaces whether a car-friendly strip mall leaves transit riders stranded with a 55-minute commute—and points the group toward a transit-adjacent district where drivers can park and train riders can walk five minutes from the station.',
        ],
        bullets: [
          'Assign Car, Public Transport, Walking, Cycle, or Bike individually for every person in the planner.',
          'Watch the fairness score and per-person breakdown in the comparison cards before picking a neighborhood.',
          'If one outlier lives far outside the city, check whether carpooling with the nearest friend cuts their travel gap in half.',
        ],
      },
      {
        heading: 'Choosing neighborhoods with built-in backup options',
        paragraphs: [
          'For groups of four to six, walk-in seating at a single popular cafe is never guaranteed on Friday or Saturday evenings. Choosing a dense hub—such as a neighborhood high street or mall-adjacent dining cluster—gives you two or three fallback spots within a five-minute walk if your first choice has an hour-long wait.',
          'Use Midway’s distance radius and category filters to verify that at least three suitable spots exist around your chosen midpoint before sending the invite.',
        ],
      },
      {
        heading: 'Closing the loop with one shareable plan',
        paragraphs: [
          'Once the group agrees on a venue, avoid sending only a restaurant name—many popular brands operate multiple branches across the same metro area. Share the exact venue coordinates and direct map route link from Midway’s Meetup Share Card so everyone navigates to the same doorstep and sees their real ETA before leaving home.',
        ],
      },
    ],
  },
  {
    slug: 'choosing-the-right-meeting-venue',
    category: 'Venue Selection',
    title: 'How to Choose the Right Meeting Spot: Cafes, Sports Turfs, Parks & Quiet Venues',
    summary:
      'Not every meetup calls for a noisy restaurant. Match your midpoint venue to your group’s goal—whether it is a quick coffee catch-up, weekend box cricket, remote coworking, or family dinner.',
    readTime: '5 min read',
    publishedDate: 'May 2026',
    updatedDate: 'December 2026',
    takeaways: [
      'Filter by budget tier upfront so every attendee feels comfortable without awkward bill surprises.',
      'Check opening hours and peak seating rules before committing to a cafe for a 2-hour catch-up.',
      'Rotate between active venues (turfs, bowling, parks) and food spots to keep regular friend meetups fresh.',
    ],
    sections: [
      {
        heading: 'Match the venue acoustics to the purpose of the meetup',
        paragraphs: [
          'A venue with a 4.6 rating can still be the wrong choice if its atmosphere clashes with why you are meeting. High-energy microbreweries and sports bars work well for birthday celebrations, but make it exhausting for four old classmates to actually hear each other over dinner.',
          'For catch-ups where conversation is the main event, look for neighborhood cafes with outdoor courtyards, botanical parks during cooler mornings, or quieter sit-down restaurants slightly off the busiest intersection.',
        ],
      },
      {
        heading: 'Active meetups: sports turfs, bowling, and outdoor hangouts',
        paragraphs: [
          'Dinner meetups are easy to plan, yet active outings often create stronger memories—and naturally break the ice when inviting new friends or coworkers into a group. Box cricket turfs, badminton arenas, bowling alleys, and weekend park walks give everyone something shared to do before grabbing a quick bite nearby.',
          'When planning a turf or arena session, prioritize two things alongside midpoint fairness: reliable lighting/parking and proximity to casual eateries for post-game refreshments. Midway’s Games & Entertainment filter surfaces sports turfs and fun venues right alongside nearby cafes so you can pair both in one area.',
        ],
      },
      {
        heading: 'Budget clarity keeps recurring meetups inclusive',
        paragraphs: [
          'Nothing dampens a monthly friend catch-up faster than picking an upscale fine-dining restaurant when half the group is saving money or on a student budget. Setting expectations early—whether that means free parks, under-₹200 local cafes, or mid-range ₹500–₹1,000 dining—ensures everyone can say yes comfortably.',
        ],
        bullets: [
          'Free & outdoor: public parks, botanical gardens, lakeside promenades, and community plazas.',
          'Casual & budget-friendly: bakeries, filter-coffee cafes, ice-cream parlors, and neighborhood food streets.',
          'Group celebration: full-service restaurants, rooftop lounges, bowling alleys, and booked sports turfs.',
        ],
      },
      {
        heading: 'Use the four-point check before heading out',
        paragraphs: [
          'Before your group leaves home, run a 30-second sanity check on the selected card: verify that the spot is currently open, check closing times so you are not rushed out after 40 minutes, confirm distance from the transit stop or parking lot, and keep one nearby backup saved in your Midway Favorites list.',
        ],
      },
    ],
  },
];

export const FAQ_ITEMS: FaqEntry[] = [
  {
    question: 'How does Midway find a fair midpoint between two or more people?',
    answer:
      'Midway computes the geographic center of all starting points, discovers practical neighborhoods and transit hubs around that center, and compares real travel times for each participant. Hubs are ranked by fairness—balancing the lowest average commute with the smallest travel-time gap between the fastest and slowest traveler.',
  },
  {
    question: 'How many friends or starting locations can I add?',
    answer:
      'You can calculate a fair midpoint for anywhere from 2 to 6 starting locations at once. Each participant can have a custom name and their own travel mode, such as Car, Public Transport, Walking, Cycle, or Bike / Scooter.',
  },
  {
    question: 'Can different friends use different modes of transport?',
    answer:
      'Yes. You can set a group-wide default travel mode or pick an individual travel mode next to any participant’s input. Midway calculates each person’s route using their selected mode so drivers and public-transit commuters are balanced fairly.',
  },
  {
    question: 'Is Midway free to use?',
    answer:
      'Yes, Midway is completely free to use with no account required for finding midpoints, exploring nearby places, or sharing directions. Signing in with Google is optional and only needed if you want to sync saved favorite places and meetup history across devices.',
  },
  {
    question: 'How is my GPS location handled when I click "Use current location"?',
    answer:
      'Your browser only requests GPS access when you explicitly tap the locate icon inside a starting location field. Those coordinates are used solely to fill in your starting address and compute routes for your current meetup plan. Midway never tracks your background location or sells location data.',
  },
  {
    question: 'What kind of places can I discover around the midpoint?',
    answer:
      'You can browse curated nearby spots across Food & Drinks (restaurants, cafes, bakeries, desserts), Games & Entertainment (sports turfs, bowling, cinemas, arcades), Hangout Spots (parks, malls, lounges), and Activities (museums, galleries, sports complexes), plus filter by distance, budget, and opening status.',
  },
  {
    question: 'How do I share the final meeting point with my group?',
    answer:
      'Select any recommended venue or midpoint hub and open the Meetup Share Card directly below the map. You can copy a one-tap shareable plan link, copy a formatted WhatsApp/text invite summary, or open turn-by-turn Google Maps directions.',
  },
  {
    question: 'What happens if Google Maps daily limits are reached?',
    answer:
      'Midway is built with automatic OpenStreetMap fallback support (Photon/Nominatim search, OSRM routing, Overpass nearby discovery, and Leaflet maps) so you can continue planning midpoints and sharing meetup links without interruption.',
  },
];
