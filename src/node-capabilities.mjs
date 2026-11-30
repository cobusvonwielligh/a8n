// The compiler owns this catalog. Editor and model consumers must not advertise
// operations absent from it. All entries describe the bounded native subset,
// not full n8n execution support.
const freeze=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const item of Object.values(v))freeze(item);Object.freeze(v);}return v;};
export const nodeCatalog=freeze({
 webhook:{label:'Webhook',versions:[2],inputs:0,outputs:1,description:'Receive a POST request',controls:[
  {path:'httpMethod',label:'HTTP method',kind:'select',values:['POST']},
  {path:'path',label:'Webhook path',kind:'string'},
  {path:'responseMode',label:'Response mode',kind:'select',values:['responseNode']},
  {path:'authentication',label:'Authentication',kind:'select',values:['none']}]},
 set:{label:'Edit fields',versions:[3.4],inputs:1,outputs:1,description:'Map fields into a new record',controls:[
  {path:'assignments.assignments',label:'Field mappings',kind:'mappings',types:['number','string','boolean']}]},
 if:{label:'If / condition',versions:[2.2],inputs:1,outputs:2,description:'Choose the true or false branch',controls:[
  {path:'conditions.combinator',label:'Combine conditions',kind:'select',values:['and','or']},
  {path:'conditions.conditions',label:'Conditions',kind:'conditions',min:1,max:16}]},
 respondToWebhook:{label:'Respond to webhook',versions:[1.4],inputs:1,outputs:0,description:'Return all mapped data as JSON',controls:[
  {path:'respondWith',label:'Response format',kind:'select',values:['json']},
  {path:'responseBody',label:'Response body',kind:'expression',values:['={{ $json }}']},
  {path:'options.responseCode',label:'HTTP status',kind:'integer',min:200,max:599,excluded:[204,205,304]}]},
 noOp:{label:'No operation',versions:[1],inputs:1,outputs:1,description:'Pass incoming data through unchanged',controls:[]}
});
const eq={equals:{label:'Equals',operator:'==='},notEquals:{label:'Does not equal',operator:'!=='}};
export const conditionCatalog=freeze({
 number:{...eq,gt:{label:'Greater than',operator:'>'},gte:{label:'Greater than or equal',operator:'>='},lt:{label:'Less than',operator:'<'},lte:{label:'Less than or equal',operator:'<='}},
 string:{...eq,contains:{label:'Contains',operator:'contains'},notContains:{label:'Does not contain',operator:'notContains'},startsWith:{label:'Starts with',operator:'startsWith'},endsWith:{label:'Ends with',operator:'endsWith'}},
 boolean:{...eq}
});
export const capabilities=freeze(Object.fromEntries(Object.entries(nodeCatalog).map(([name,entry])=>[name,entry.versions])));
