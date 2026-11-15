export const openAICosts={
  routine:{inputTokens:2200,outputTokens:400,inputRate:.10,outputRate:.50},
  large:{inputTokens:9000,outputTokens:1200,inputRate:.10,outputRate:.50},
  advanced:{inputTokens:4000,outputTokens:650,inputRate:1,outputRate:5},
  grading:{inputTokens:6500,outputTokens:1100,inputRate:1,outputRate:5},
};

export function inferenceEstimate(mix,fx,attemptsPerOperation) {
  return Object.entries(mix).reduce((total,[task,count])=>{
    const item=openAICosts[task];
    return total+count*(item.inputTokens*item.inputRate+item.outputTokens*item.outputRate)/1e6;
  },0)*fx*attemptsPerOperation;
}

export function contribution({gross,refundLoss=0,taxRate,fees,ai,other,subsidy}) {
  const inputs=[gross,refundLoss,taxRate,fees,ai,other,subsidy];
  if(inputs.some(value=>typeof value!=='number'||!Number.isFinite(value)||value<0)||refundLoss>gross)return null;
  const revenue=(gross-refundLoss)/(1+taxRate);
  const net=revenue-fees-ai-other-subsidy;
  return {revenue,contribution:net,margin:revenue>0?net/revenue:null};
}
