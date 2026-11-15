// Only explicit numeric problems in these formats are machine-verified.
const amount = '(-?\\d{1,8}(?:\\.\\d{1,2})?)';
const arithmetic = new RegExp(`^(?:calculate|evaluate|what is)\\s+${amount}\\s*([+−*/×÷-])\\s*${amount}\\s*[?.!]?\\s*$`,'i');
const breakEven = new RegExp(`^What is the break-even volume in units for fixed costs of ${amount}, a unit price of ${amount}, and a variable cost per unit of ${amount}\\?$`,'i');

export function numericalResult(question) {
  const volume=question.trim().match(breakEven);
  if(volume){
    const [fixed,price,variable]=volume.slice(1).map(Number);
    if(fixed<0||price<=variable||variable<0)return null;
    return fixed/(price-variable);
  }
  const terms=question.trim().match(arithmetic);
  if(!terms)return null;
  const left=Number(terms[1]),right=Number(terms[3]);
  switch(terms[2]){
    case '+':return left+right;
    case '−':case '-':return left-right;
    case '*':case '×':return left*right;
    default:return right===0?null:left/right;
  }
}

export function verifyNumericalQuestion(item) {
  const answer=numericalResult(item.question);
  if(answer===null||!Number.isFinite(answer))return null;
  const options=item.options.map(option=>option.trim());
  if(options.some(option=>! /^-?\d{1,12}(?:\.\d{1,6})?$/.test(option)))return false;
  const numbers=options.map(Number);
  if(new Set(numbers).size!==4)return false;
  return Math.abs(numbers[item.correctIndex]-answer)<1e-8 &&
    numbers.filter(number=>Math.abs(number-answer)<1e-8).length===1;
}
