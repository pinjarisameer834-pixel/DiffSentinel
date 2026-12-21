/**
 * Demo PR diff with intentional vulnerabilities, Sonar smells,
 * lint violations, and zero test coverage — safe for local demos only.
 */
export const SAMPLE_DIFF = `diff --git a/src/auth.js b/src/auth.js
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/src/auth.js
@@ -0,0 +1,14 @@
+var API_KEY = "sk-live-demo-secret-key-12345"
+
+export function login(user, password) {
+  if (user == "admin" && password == "admin123") {
+    eval("console.log('admin login')")
+    return true
+  }
+  return false
+}
+
+export function renderProfile(html) {
+  document.body.innerHTML = html
+}
diff --git a/src/api.js b/src/api.js
new file mode 100644
index 0000000..2222222
--- /dev/null
+++ b/src/api.js
@@ -0,0 +1,16 @@
+export async function fetchUser(id) {
+  var url = "/api/users/" + id
+  const res = await fetch(url)
+  return res.json()
+}
+
+export function divide(a, b) {
+  return a / b
+}
+
+export function parseConfig(raw) {
+  // TODO: validate input before production
+  console.log("parsing", raw)
+  return JSON.parse(raw)
+}
diff --git a/src/utils.js b/src/utils.js
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/src/utils.js
@@ -0,0 +1,12 @@
+export function retry(fn, times) {
+  for (var i = 0; i < times; i++) {
+    try {
+      return fn()
+    } catch (e) {}
+  }
+  return null
+}
+
+export function isEnabled(flag) {
+  if (flag === true) {
+    return true
+  }
+  return false
+}
`

export const SAMPLE_META = {
  title: 'Demo PR — auth + api utilities',
  files: 3,
  issues: 'Secrets, eval, XSS, loose equality, missing tests, no error handling',
}

export const REVIEW_STEPS = ['parse', 'code', 'sonar', 'lint', 'tests', 'report']
