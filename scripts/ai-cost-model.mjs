import { readFile } from 'node:fs/promises';

const defaults = {
  // Illustrative exchange rate and share, not observed platform measurements.
  inrPerUsd: 90, paidShare: 0.60, overhead: 1.10,
  // January 2027 standard list price per million text tokens in USD.
  rates: { lite: {input:.30,output:2.50}, flash: {input:1.50,output:7.50} },
  tasks: {
    routine: {model:'lite',input:3000,output:650},
    advanced:{model:'flash',input:8000,output:1600},
    quiz:    {model:'lite',input:11000,output:2200},
    pack:    {model:'lite',input:16000,output:2500},
    grading: {model:'flash',input:14000,output:3700},
  },
  scenarios: {
    light:    {routine:8,advanced:2,quiz:2,pack:1,grading:0},
    moderate: {routine:20,advanced:6,quiz:4,pack:3,grading:2},
    heavy:    {routine:45,advanced:15,quiz:8,pack:6,grading:4},
  },
};
const input = process.argv[2] ? JSON.parse(await readFile(process.argv[2],'utf8')) : defaults;
console.log('Illustrative standard-rate AI cost, INR. Output includes reasoning tokens. Costs exclude hosting, taxes, and payment fees.');
const rows=[];
const money=n=>Number(n.toFixed(2));
for(const active of [50,150,300])for(const [scenario,counts] of Object.entries(input.scenarios)){
  const usd=Object.entries(counts).reduce((sum,[key,count])=>{
    const item=input.tasks[key],rate=input.rates[item.model];
    return sum+count*(item.input*rate.input+item.output*rate.output)/1_000_000;
  },0)*input.overhead;
  const perActive=usd*input.inrPerUsd,perPaying=perActive/input.paidShare;
  rows.push({active,scenario,platformINR:money(perActive*active),perActiveINR:money(perActive),perPayingINR:money(perPaying),
    monthly129Pct:money(perPaying/129*100),sixMonth99Pct:money(perPaying/99*100),yearly79Pct:money(perPaying/79*100)});
}
console.table(rows);
