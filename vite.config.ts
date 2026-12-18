import { defineConfig } from 'vite'

const [owner, repository] = (process.env.GITHUB_REPOSITORY ?? '').split('/')
const isUserSite = repository === `${owner}.github.io`

export default defineConfig({
  build: { rollupOptions: { input: ['index.html', 'arcade/index.html', 'glass/index.html', 'terrain/index.html', 'drill/index.html'] } },
  // A project site is hosted at /<repository>/; a user site is hosted at /.
  base: process.env.GITHUB_ACTIONS && !isUserSite && repository ? `/${repository}/` : '/',
})
