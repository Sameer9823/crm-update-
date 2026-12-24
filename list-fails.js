const r = require('./vitest.json')
const out = []
for (const x of r.testResults || []) {
  for (const a of x.assertionResults || []) {
    if (a.status === 'failed') {
      const msg = (a.failureMessages || []).join('\n')
      out.push('==== ' + String(x.name).split('/').pop() + ' :: ' + a.fullName + '\n' + msg.slice(0, 1200) + '\n')
    }
  }
}
require('fs').writeFileSync('failmsgs.txt', out.join('\n'))
console.log('written', out.length)