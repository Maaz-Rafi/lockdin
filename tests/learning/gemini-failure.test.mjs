import test from 'node:test';
import assert from 'node:assert/strict';
import { geminiFailure } from '../../src/lib/gemini/failure.mjs';

test('Gemini failures identify configuration, quota, model, timeout and blocked responses', () => {
  for (const [error, code] of [
    [{status:400,errorDetails:[{reason:'API_KEY_INVALID'}]},'AI_KEY_REJECTED'],
    [{status:401},'AI_KEY_REJECTED'], [{status:403},'AI_ACCESS_DENIED'],
    [{status:404},'AI_MODEL_UNAVAILABLE'], [{status:429},'AI_QUOTA_EXCEEDED'],
    [{name:'AbortError'},'AI_TIMEOUT'], [{status:504},'AI_TIMEOUT'],
    [{name:'Error',message:'Request aborted when fetching https://example.invalid'},'AI_TIMEOUT'],
    [{response:{promptFeedback:{blockReason:'SAFETY'}}},'AI_RESPONSE_BLOCKED'],
    [{status:400},'AI_REQUEST_REJECTED'], [{status:503},'AI_PROVIDER_UNAVAILABLE'],
  ]) assert.equal(geminiFailure(error).code, code);
  assert.equal(geminiFailure({status:429}).httpStatus,429);
});
test('Gemini errors never expose raw messages, details or unknown status values', () => {
  const secret='do-not-expose-this-credential';
  for(const status of [400,401,403,404,429,500,503,secret]) {
    const safe=geminiFailure({status,message:secret,errorDetails:[{reason:secret,metadata:{key:secret}}]});
    assert.ok(!JSON.stringify(safe).includes(secret));
  }
  assert.equal(geminiFailure(null).code,'AI_PROVIDER_UNAVAILABLE');
});
