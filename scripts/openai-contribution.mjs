import { readFile } from 'node:fs/promises';
import { contribution,inferenceEstimate } from '../src/lib/ai/contribution.mjs';

// Editable sensitivity inputs, not statements about actual contracts, taxes or traffic.
const defaults={fx:90,overhead:1.10,allocatedHostingInr:4000,discount:0.10,refundLossRate:0.02,
  taxRate:0.18,feeRate:0.025,trialAccounts:300,trialCostPerStudent:2.50};
const config=process.argv[2]?{...defaults,...JSON.parse(await readFile(process.argv[2],'utf8'))}:defaults;
for(const [name,value] of Object.entries(config))
  if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw new Error('Invalid assumption: '+name);
const estimate=(mix)=>inferenceEstimate(mix,config.fx,config.overhead);
const costs={
  typical:estimate({routine:14,large:3,advanced:3,grading:1}),
  heavyUncapped:estimate({routine:40,large:12,advanced:8,grading:4}),
  hardCap:10,
};
console.log('Illustrative sensitivity only. Replace assumptions with realised receipts, captured fees, actual tax treatment, and hosting quotes.');
console.log({assumptions:config,costs,launchTrialMaximumInr:config.trialAccounts*config.trialCostPerStudent});
const rows=[];
for(const n of [50,150,300])for(const [plan,equivalent] of Object.entries({Monthly:129,SixMonths:99,Yearly:79})){
  for(const scenario of ['typical','hardCap']){
    const gross=n*equivalent*(1-config.discount);
    const fees=gross*config.feeRate;
    const ai=n*costs[scenario];
    const subsidy=config.trialAccounts*config.trialCostPerStudent;
    const result=contribution({gross,refundLoss:gross*config.refundLossRate,taxRate:config.taxRate,
      fees,ai,other:config.allocatedHostingInr,subsidy});
    if(!result)throw new Error('Contribution assumptions are inconsistent.');
    const unit=result.revenue/n-fees/n-ai/n;
    rows.push({plan,n,scenario,gross:gross.toFixed(2),netRevenue:result.revenue.toFixed(2),fees:fees.toFixed(2),
      ai:ai.toFixed(2),hosting:config.allocatedHostingInr,trialSubsidy:subsidy,contribution:result.contribution.toFixed(2),
      margin:result.margin===null?'—':(result.margin*100).toFixed(1)+'%',
      breakEven:unit>0?Math.ceil((config.allocatedHostingInr+subsidy)/unit):'Unavailable'});
  }
}
console.table(rows);
