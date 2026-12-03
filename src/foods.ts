export interface Food {
  id: string;
  singular: string;
  plural: string;
  svg: string;
}

function drawing(body: string): string {
  return `<svg viewBox="0 0 64 64" class="food" focusable="false" aria-hidden="true">${body}</svg>`;
}

const apple = drawing(`
  <path d="M34 13c1.2-5 7-7 11-3.5" fill="none" stroke="#7a4a28" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M34 15c6-2 13 2 11 9-5-1.5-9-.4-11-5z" fill="#3caf55"/>
  <path d="M32 22c-11 .6-19 11-17.2 23.2C16.6 55 24 60 32 60s15.4-5 17.2-14.8C51 33 43 22.6 32 22z" fill="#ef4545"/>
  <ellipse cx="24.5" cy="34" rx="6" ry="4" fill="#fff" opacity=".35"/>
`);

const banana = drawing(`
  <path d="M16 22c8 2 16 10 20 18 4 8 4 16-2 20" fill="none" stroke="#ffe14a" stroke-width="12" stroke-linecap="round"/>
  <path d="M16 22c8 2 16 10 20 18 4 8 4 16-2 20" fill="none" stroke="#f0b429" stroke-width="2" stroke-linecap="round"/>
  <path d="M14 20c2.4-3 6-3.2 8-.4" fill="none" stroke="#6b3f1d" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="35" cy="58" r="2.2" fill="#6b3f1d"/>
`);

const orange = drawing(`
  <circle cx="32" cy="36" r="18" fill="#ff9f1c"/>
  <path d="M32 16c2-4 7-5 9-2" fill="none" stroke="#6b3f1d" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M32 18c5-1 10 2 9 7-4-1-7 0-9-3z" fill="#3caf55"/>
  <circle cx="26" cy="32" r="1.3" fill="#fff3" />
  <circle cx="32" cy="30" r="1.3" fill="#fff3" />
  <circle cx="38" cy="34" r="1.3" fill="#fff3" />
  <ellipse cx="25" cy="30" rx="4" ry="2.6" fill="#fff" opacity=".28"/>
`);

const strawberry = drawing(`
  <path d="M32 20c8 6 14 14 14 22a14 14 0 0 1-28 0c0-8 6-16 14-22z" fill="#e23d55"/>
  <path d="M22 22c3-6 8-8 10-8s7 2 10 8c-4 1-8 0-10-3-2 3-6 4-10 3z" fill="#3caf55"/>
  <circle cx="27" cy="36" r="1.3" fill="#ffe08a"/>
  <circle cx="34" cy="34" r="1.3" fill="#ffe08a"/>
  <circle cx="31" cy="42" r="1.3" fill="#ffe08a"/>
  <circle cx="38" cy="42" r="1.3" fill="#ffe08a"/>
  <circle cx="28" cy="46" r="1.2" fill="#ffe08a"/>
`);

const pear = drawing(`
  <ellipse cx="32" cy="44" rx="14" ry="14" fill="#b6d96a"/>
  <circle cx="32" cy="28" r="9" fill="#c6e57a"/>
  <path d="M32 16c1-4 6-5 8-2" fill="none" stroke="#6b3f1d" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M33 18c4-1 8 2 7 6-3-.6-6 .2-7-3z" fill="#3caf55"/>
  <ellipse cx="26" cy="40" rx="4" ry="3" fill="#fff" opacity=".3"/>
`);

const carrot = drawing(`
  <path d="M32 26c8 6 14 16 12 28-2 4-8 6-12 6s-10-2-12-6c-2-12 4-22 12-28z" fill="#ff8a1e"/>
  <path d="M28 30c2 10 2 20 0 28" fill="none" stroke="#f07612" stroke-width="2" stroke-linecap="round"/>
  <path d="M24 24c-6-8-4-14 0-16 2 6 4 8 8 8-2 2-4 6-8 8z" fill="#3caf55"/>
  <path d="M32 20c2-8 8-12 12-10-4 4-6 8-6 12-2 0-4 0-6-2z" fill="#46b864"/>
  <path d="M30 18c6-2 10 2 10 6-4-1-8-1-10-6z" fill="#2f9e57"/>
`);

const broccoli = drawing(`
  <path d="M30 36h4l2 18h-8z" fill="#7a9a45"/>
  <circle cx="32" cy="28" r="10" fill="#3caf55"/>
  <circle cx="20" cy="34" r="8" fill="#46b864"/>
  <circle cx="44" cy="34" r="8" fill="#2f9e57"/>
  <circle cx="26" cy="22" r="6" fill="#5dcc74"/>
  <circle cx="38" cy="22" r="6" fill="#3caf55"/>
  <circle cx="24" cy="30" r="2" fill="#fff" opacity=".25"/>
`);

const tomato = drawing(`
  <circle cx="32" cy="38" r="16" fill="#ef3d3d"/>
  <path d="M32 20c2 4 6 6 10 6-2 3-6 4-10 2-4 2-8 1-10-2 4 0 8-2 10-6z" fill="#3caf55"/>
  <ellipse cx="26" cy="34" rx="4" ry="3" fill="#fff" opacity=".28"/>
`);

export const FOODS: Food[] = [
  { id: "apple", singular: "apple", plural: "apples", svg: apple },
  { id: "banana", singular: "banana", plural: "bananas", svg: banana },
  { id: "orange", singular: "orange", plural: "oranges", svg: orange },
  { id: "strawberry", singular: "strawberry", plural: "strawberries", svg: strawberry },
  { id: "pear", singular: "pear", plural: "pears", svg: pear },
  { id: "carrot", singular: "carrot", plural: "carrots", svg: carrot },
  { id: "broccoli", singular: "broccoli", plural: "broccolis", svg: broccoli },
  { id: "tomato", singular: "tomato", plural: "tomatoes", svg: tomato },
];

const byId = new Map(FOODS.map((food) => [food.id, food]));

export function foodById(id: string): Food | undefined {
  return byId.get(id);
}
