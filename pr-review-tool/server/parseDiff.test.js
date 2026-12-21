import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mergeInputFiles, parseUnifiedDiff } from './parseDiff.js'

const SAMPLE = `diff --git a/src/math.js b/src/math.js
new file mode 100644
--- /dev/null
+++ b/src/math.js
@@ -1,8 +1,8 @@
+export function add(a, b) {
+  var total = a + b
+  if (total == 10) {
+    return total
+  }
+  return total
+}
`

describe('parseUnifiedDiff', () => {
  it('reconstructs a new file from a unified diff', () => {
    const files = parseUnifiedDiff(SAMPLE)
    assert.equal(files.length, 1)
    assert.equal(files[0].path, 'src/math.js')
    assert.match(files[0].content, /export function add/)
    assert.match(files[0].content, /var total/)
  })

  it('lets uploaded files override diff content', () => {
    const files = mergeInputFiles(SAMPLE, [
      { path: 'src/math.js', content: 'export const x = 1\n' },
    ])
    assert.equal(files[0].content, 'export const x = 1\n')
  })

  it('pads missing reconstructed lines with empty strings', () => {
    const diff = `diff --git a/src/gap.js b/src/gap.js
--- a/src/gap.js
+++ b/src/gap.js
@@ -1,2 +1,2 @@
 keep
 keep2
@@ -8,1 +8,1 @@
+tail
`
    const files = parseUnifiedDiff(diff)
    assert.equal(files.length, 1)
    assert.equal(files[0].content.includes('undefined'), false)
    assert.equal(files[0].content, 'keep\nkeep2\n\n\n\n\n\ntail')
  })
})
