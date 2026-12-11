import { GeminiRequestError as ProviderError } from '../gemini/request.mjs';

export const openAIModels = ['gpt-6-luna', 'gpt-6.1-terra'];

export function openAITaskLimits(task, model) {
  if (model === openAIModels[1]) return task === 'rescue-grading' ? [12000, 8192] : [16000, 8192];
  return ['quiz','quiz-hard','battle','battle-hard','admin-questions','study-pack','studio','study-basic','study-advanced','flashcards','source-guide'].includes(task)
    ? [24000, 16384] : [16000, 8192];
}

export function schemaFromExample(value) {
  if(Array.isArray(value)) return {type:'array',items:schemaFromExample(value[0])};
  if(value&&typeof value==='object') return {type:'object',properties:
    Object.fromEntries(Object.entries(value).map(([key,field])=>[key,schemaFromExample(field)]))};
  return {type:typeof value==='number'?'number':typeof value==='boolean'?'boolean':'string'};
}

function strict(schema) {
  if (schema.type === 'object') {
    const properties = Object.fromEntries(Object.entries(schema.properties).map(([key,value])=>[key,strict(value)]));
    return { ...schema, properties, required:Object.keys(properties), additionalProperties:false };
  }
  if (schema.type === 'array') return { ...schema, items:strict(schema.items) };
  return schema;
}

export function openAIRequest({ model, prompt, schema, maxOutput, effort }) {
  return {
    model, input:prompt, store:false, service_tier:'default', max_output_tokens:maxOutput,
    reasoning:{ effort },
    text:{ format:schema ? { type:'json_schema', name:'lockdin_answer', strict:true, schema:strict(schema) }
      : { type:'json_object' } },
  };
}

export function openAIUsage(usage) {
  const output=usage?.output_tokens;
  const reasoning=usage?.output_tokens_details?.reasoning_tokens ?? 0;
  return {
    promptTokenCount:usage?.input_tokens,
    cachedContentTokenCount:usage?.input_tokens_details?.cached_tokens,
    candidatesTokenCount:Number.isSafeInteger(output)&&Number.isSafeInteger(reasoning)?output-reasoning:undefined,
    thoughtsTokenCount:reasoning,
    totalTokenCount:usage?.total_tokens,
  };
}

const diagnosticCodes = new Set([
  'credit_balance_exhausted','insufficient_quota','organization_usage_limit_exceeded','organization_spend_limit_exceeded',
  'project_spend_limit_exceeded','rate_limit_exceeded','model_not_found','invalid_api_key','insufficient_permissions',
  'invalid_json_schema','invalid_request_error','unsupported_value',
]);

export function openAIErrorCode(error) {
  const code = error?.code ?? error?.type;
  return typeof code === 'string' && diagnosticCodes.has(code) ? code : null;
}

export async function generateOpenAI({ client, payload, signal, progress, onFinish, timeout }) {
  const started=performance.now();
  const deadline=AbortSignal.timeout(timeout);
  const combined=AbortSignal.any([deadline,signal]);
  let usage, http=null, status='failed';
  try {
    combined.throwIfAborted();
    const response=await client.responses.create(payload,{signal:combined,maxRetries:0});
    http=200;
    usage=openAIUsage(response.usage);
    if (response.status === 'incomplete' && response.incomplete_details?.reason === 'max_output_tokens')
      throw new ProviderError('OUTPUT_LIMIT');
    if (response.status === 'incomplete' && response.incomplete_details?.reason === 'content_filter')
      throw new ProviderError('BLOCKED',undefined,[],{promptFeedback:{blockReason:'BLOCKED'}});
    if (response.output?.some(item=>item.type==='message'&&item.content?.some(part=>part.type==='refusal')))
      throw new ProviderError('BLOCKED',undefined,[],{promptFeedback:{blockReason:'BLOCKED'}});
    if (response.status !== 'completed') throw new ProviderError('INVALID_RESPONSE');
    const answer=response.output_text?.trim();
    if (!answer) throw new ProviderError('EMPTY_RESPONSE');
    const firstMs=Math.round(performance.now()-started);
    progress?.('answering');
    status='success';
    return {text:answer,model:payload.model,firstMs,kind:'primary'};
  }catch(error){
    if (signal.aborted) {status='cancelled';throw signal.reason;}
    if (deadline.aborted || error?.name==='APIConnectionTimeoutError') {status='timeout';throw new ProviderError('TIMEOUT');}
    if (error instanceof ProviderError) throw error;
    if (Number.isInteger(error?.status)) {
      http=error.status;
      throw Object.assign(new ProviderError('HTTP',http),{ providerCode:openAIErrorCode(error) });
    }
    throw new ProviderError('NETWORK');
  }finally{
    await onFinish({usage,http,status,latency:Math.round(performance.now()-started)});
  }
}
