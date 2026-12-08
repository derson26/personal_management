import base from '/home/user/personal_management/playwright.config'
export default { ...base, testDir: '/home/user/personal_management/tests/e2e', use: { ...base.use, launchOptions: { executablePath: '/opt/pw-browsers/chromium' } } }
