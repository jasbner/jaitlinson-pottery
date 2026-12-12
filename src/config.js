// Shop settings shown in the browser. The Cloud Functions (functions/config.js) are the
// source of truth for prices, shipping and where we ship; keep these in sync for display.

export const CONTACT_EMAIL = 'jasbner@gmail.com';

// The only account that can use /admin. Keep in sync with firestore.rules, storage.rules
// and functions/config.js (the rules are what actually enforce it).
export const ADMIN_EMAIL = 'jasbner@gmail.com';

export const DELIVERY = {
  ship: { label: 'Ship to me', detail: 'Contiguous US only', amount: 15 },
  pickup: { label: 'Local pickup', detail: "We'll email you to arrange a time", amount: 0 },
};

// The 48 contiguous states plus DC (no Hawaii, Alaska, territories or APO/FPO).
export const SHIPPABLE_STATES = [
  ['AL', 'Alabama'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'],
  ['FL', 'Florida'], ['GA', 'Georgia'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'],
  ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'],
  ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'],
  ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'],
  ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'],
  ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'],
  ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'],
  ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'],
  ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
];
