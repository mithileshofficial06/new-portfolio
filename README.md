# Mithilesh KS, portfolio

![A desk with a red computer, and the name Mithilesh KS](src/app/opengraph-image.jpg)

The personal site of Mithilesh KS, developer and designer in Chennai: **[mithileshhh.vercel.app](https://mithileshhh.vercel.app)**

It opens on a photo of a desk. Click the computer and you sit in front of it. Click again and you are inside the site.

## What is on the page

| Section | What it does | Code in `src/components/` |
|---|---|---|
| The desk | One photo and two clicks are the way in. A link to a section, such as `/#work`, skips it. | `desk-hero/` |
| About me | Scrolling plays a film in which a crowd forms what the words say. | `about-crowd/` |
| Projects | Sixteen cards lay themselves into a ring. Scroll, pull or step through it, or read it as a list. | `project-ring/` |
| Hackathons & leadership | A red marble runs through one big machine, forwards and backwards with the scroll. Each stop moves the way that project works. | `marble-machine/` |
| Skills | The machine ends in a music box. Every metal tooth is a skill, every stretch of paper a project that uses it. The sound is off until you turn it on. | `marble-machine/` |
| Contact | A cable to plug into one of four sockets: email, LinkedIn, GitHub, résumé. | `contact-fine/` |

## Running it

```bash
npm install
npm run dev                  # http://localhost:3000
npm run build && npm start   # production
npm run lint
npx tsc --noEmit             # types, after the first dev or build
```

## How it is built

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Motion and Lenis.

- **The moving pictures** are drawn in WebGL2 without a library: the crowd, the ring, the machine and the cable each have their own code for it.
- **The marble machine** is a film made in Blender. The browser's own video decoder (WebCodecs) unpacks its pictures one by one, which is why it can also run backwards and stop anywhere.
- **Loading:** a section gets ready in small steps while nothing moves, and draws only while it can be seen. The film of the machine is loaded only when a visitor comes near it.
- **Nobody misses anything.** With reduced motion, without WebGL2 or without scripts, the same words come with still pictures and plain lists. Screen readers get everything as text.

## Where things are

| | |
|---|---|
| `src/app/page.tsx` | The order of the sections |
| `src/lib/content.ts` | Name, links and menu |
| `src/lib/projects.ts` | The projects in the ring |
| `src/components/about-crowd/parts.ts` | The words of About |
| `src/components/marble-machine/parts.ts` | The words of Hackathons and Skills |
| `src/app/globals.css` | Colours and type |
| `public/` | Pictures and films |

Some files in `src/components/` belong to the earlier dark version of the site and are no longer used, for example `hero.tsx`, `stack.tsx` and `why.tsx`.

## Credits

The people in About are made from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT). Their licence is in `public/crowd/LICENSE.txt` and has to stay with those files. The materials in the Blender scenes are from [Poly Haven](https://polyhaven.com) (CC0).
