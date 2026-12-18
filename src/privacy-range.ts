export const privacyPeriods = ["Daily","Weekly","Monthly","Yearly"] as const;
export type PrivacyPeriod = typeof privacyPeriods[number];

// The selected day is a local calendar date. Use UTC arithmetic to avoid DST shifts.
export function privacyRange(period:PrivacyPeriod, day:string) {
  const start=new Date(day+"T00:00:00Z");
  if(!Number.isFinite(start.getTime()))return {from:"",to:""};
  if(period==="Weekly")start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  if(period==="Monthly")start.setUTCDate(1);
  if(period==="Yearly")start.setUTCMonth(0,1);
  const end=new Date(start);
  if(period==="Weekly")end.setUTCDate(start.getUTCDate()+6);
  if(period==="Monthly")end.setUTCMonth(start.getUTCMonth()+1,0);
  if(period==="Yearly")end.setUTCMonth(11,31);
  return {from:start.toISOString().slice(0,10),to:end.toISOString().slice(0,10)};
}