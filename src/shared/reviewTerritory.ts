import lists from './reviewDistricts.json' with {type:'json'};

const clean = (s:string) => s.trim().replace(/\s+/g,' ').toLowerCase();
const allowed = { CA: new Set(lists.CA.map(clean)), TX: new Set(lists.TX.map(clean)) };

export function territoryApproved(input:unknown) {
  if (!input || typeof input !== 'object') return false;
  const {state,district} = input as Record<string,unknown>;
  if ((state !== 'CA' && state !== 'TX') || typeof district !== 'string') return false;
  const key = clean(district);
  if (state==='TX' && /calvert|lapryor/.test(key.replace(/[^a-z]/g,''))) return false;
  return allowed[state].has(key);
}
