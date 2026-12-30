// Test data for search-text.test.ts, used nowhere else: what Sparkz gave a search engine
// before ORD-2608, taken from main at 29767d190d85d4fc6b003f9aa7e4fa7d4d37bcb8, except the
// headline, the form and the feed lines, which are from main at
// 3899b85cac62d75b385fb4199db755d5b4508d87, which has the new look. It is a record of the
// fault, so do not tidy it or bring it up to date.
export const BEFORE = {
  // The three titles in layout.tsx.
  titles: {
    search: "Sparkz - light a Hearth, grow it with sparks",
    openGraph: "Sparkz - light a Hearth, grow it with sparks",
    twitter: "Sparkz - light a Hearth, grow it with sparks",
  },
  // The three descriptions in layout.tsx.
  descriptions: {
    search:
      "Every Sparkz project is a Hearth. Every show, drop and launch is a Spark that grows it. Back the album, back the show.",
    openGraph:
      "Every Sparkz project is a Hearth. Every show, drop and launch is a Spark that grows it. Back the album, back the show.",
    twitter: "Back the album, back the show.",
  },
  // The home page, page.tsx, as that version rendered it signed out. Left out: the class and
  // style attributes, the live feed (ActivityStrip), both forms (JoinForm and JoinTeamForm), the
  // project pictures (Avatar) and the signed-in part (MyHome). JoinTeamForm and the feed have
  // their own records below, and so does the line beside the headline, which the new look put in
  // one paragraph. The project names, their short texts (except ZABAL's, from lib/showcase.ts)
  // and the beta link are the test's sample data. Line breaks here are only for reading; the
  // pieces are joined with nothing between them.
  home: [
    '<link rel="preload" as="image" href="/brand/sparkz-logo.png"/>',
    '<main>',
    '<div>',
    '<section>',
    '<div aria-hidden="true"></div>',
    '<div><img src="/brand/sparkz-logo.png" alt="" width="48" height="48"/><h1>Where The ZAO&#x27;s projects live.</h1>',
    '<p>Everyone who helps, person or agent, gets fair credit.</p>',
    '<p>A Hearth is a project&#x27;s page: who helps, what it has done and what it needs.</p>',
    '<a href="#showcase">See the projects</a></div></section>',
    '<div>',
    '<section aria-labelledby="live-heading"><h2 id="live-heading">Happening now</h2></section>',
    '<section id="showcase" aria-labelledby="projects-heading"><h2 id="projects-heading">Projects</h2>',
    '<div data-view="list"><script>try{if(localStorage.getItem("sparkz:projects-view")==="cards")document.currentScript.parentElement.setAttribute("data-view","cards")}catch(e){}</script>',
    '<div>',
    '<div role="group" aria-label="Show projects as">',
    '<button type="button" aria-pressed="true">List</button>',
    '<button type="button" aria-pressed="false">Cards</button></div></div>',
    '<div>',
    '<ul>',
    '<li>',
    '<a href="/c/wavewarz"><span aria-hidden="true"></span><span><span>WaveWarZ</span><span>Music battles.</span></span><span aria-hidden="true">›</span></a></li>',
    '<li>',
    '<a href="/c/zabal"><span aria-hidden="true"></span><span><span>ZABAL</span><span>The ZAO&#x27;s culture community, with ZABAL GAMEZ.</span></span><span aria-hidden="true">›</span></a>',
    '<a href="/c/zabal-gamez">Also: ZABAL GAMEZ</a></li></ul>',
    '<p>Also in The ZAO:',
    '<a href="/c/zao-fractal">ZAO Fractal</a>',
    '<a href="/c/zao-newsletter">ZAO Newsletter</a></p></div>',
    '<ul>',
    '<li>',
    '<a href="/c/wavewarz"><span aria-hidden="true"></span><span><span>WaveWarZ</span><span>Music battles.</span></span></a></li>',
    '<li>',
    '<a href="/c/zao-fractal"><span aria-hidden="true">ZAO Fractal</span><span><span>ZAO Fractal</span><span>Members meet.</span></span></a></li>',
    '<li>',
    '<a href="/c/zabal"><span aria-hidden="true"></span><span><span>ZABAL</span><span>The ZAO&#x27;s culture community, with ZABAL GAMEZ.</span></span></a>',
    '<a href="/c/zabal-gamez">Also: ZABAL GAMEZ</a></li>',
    '<li>',
    '<a href="/c/zao-newsletter"><span aria-hidden="true">ZAO Newsletter</span><span><span>ZAO Newsletter</span><span>News.</span></span></a></li></ul>',
    '<p>',
    '<a href="/explore">See all 5 Hearths</a></p></div></section></div>',
    '<div>',
    '<div>',
    '<details><summary>About Sparkz</summary>',
    '<div>',
    '<p>Sparkz is The ZAO&#x27;s home for ZAO projects. Every project gets a Hearth: one home for the people who back it, help it and show up for it. Find a Hearth you believe in and boost it. It is free, and you can sign in with Farcaster.</p>',
    '<p>',
    '<a href="/demo">How it works</a>',
    '<a href="https://example.com/beta" target="_blank" rel="noopener noreferrer">Try the iOS beta</a></p>',
    '<div>',
    '<div>',
    '<h3>Boost a Hearth</h3>',
    '<p>A free boost on a Hearth page says you back the work. Sign in once and it is one tap.</p></div>',
    '<div>',
    '<h3>Follow people</h3>',
    '<p>Follow the Farcaster accounts behind a Hearth and keep up with what they do.</p></div>',
    '<div>',
    '<h3>See what a Hearth is doing</h3>',
    '<p>Each Hearth page lists its backers, its links and its Sparks: events, moments and bounties.</p></div>',
    '<div>',
    '<h3>Find a Hearth</h3>',
    '<p>Browse Explore or Search to find Hearths by name, type and status.</p></div>',
    '<div>',
    '<h3>Back the work</h3>',
    '<p>Every ZAO project gets a Hearth: a home where people back the show, the festival, and the music.</p></div>',
    '<div>',
    '<h3>Keep the record</h3>',
    '<p>Every backer, helper and show is part of the record. The Hearth grows on it, and it stays in the open.</p></div>',
    '<div>',
    '<h3>Owned by its people</h3>',
    '<p>Open source and member-owned. It is part of The ZAO, and nobody rents you a login.</p></div></div></div></details>',
    '<details><summary>Have a ZAO project?</summary>',
    '<div>',
    '<p>Hearths are for ZAO projects. Join The ZAO, then propose yours; Zaal approves who opens each Hearth. Join the list and we will be in touch.</p>',
    '<div></div></div></details>',
    '<details><summary>Help build Sparkz</summary>',
    '<div>',
    '<p>Sparkz is open source and built in the open with The ZAO. Any other collective can fork it for their own. Apply to the team with a name and a wallet.</p>',
    '<div></div></div></details></div></div></div></main>',
  ].join(""),
  // Header.tsx of that version, signed out. Left out: the class and style attributes, the logo
  // picture (Flame), the app's back button (AppBack), the "Add" button (AddMiniApp), the phone
  // menu (MobileNav) and the address of the Feedback link. "Sign in" and "Try Sparkz" are the
  // test's stand-ins for HeaderAuth and TryCta.
  header: [
    '<header>',
    '<div>',
    '<a href="/"><span>Sparkz</span></a>',
    '<nav>',
    '<a href="/explore">Explore</a>',
    '<a href="/explore?music=1">Listen</a>',
    '<a href="/demo">How it works</a>',
    '<a href="" target="_blank" rel="noopener noreferrer">Feedback</a></nav>',
    '<div>',
    '<a>Sign in</a>',
    '<a>Try Sparkz</a></div></div></header>',
  ].join(""),
  // The line beside the headline in page.tsx, as the version with the new look rendered it,
  // without the class attributes.
  headline:
    '<p><b>Everyone who helps, person or agent, gets fair credit.</b>A Hearth is a project&#x27;s page: who helps, what it has done and what it needs.</p>',
  // JoinTeamForm.tsx, the "Help build Sparkz" form, as the version with the new look rendered it
  // on the home page signed out, without the class attributes.
  form: [
    '<div>',
    '<div>',
    '<label>Name (required)<input maxLength="60" placeholder="your name or handle" value=""/></label>',
    '<label>Crypto wallet address (starts with 0x)<input placeholder="0x..." spellCheck="false" value=""/></label>',
    '<label>Farcaster or X handle (optional)<input maxLength="60" placeholder="@you" value=""/></label></div>',
    '<div><button disabled="">Apply to the team</button></div></div>',
  ].join(""),
  // The three places in ActivityStrip.tsx, as source lines without className, because the
  // feed loads in the browser: after the first count, between a feed line and its time, and
  // between a number and its label. Also from the version with the new look.
  feed: [
    '            {projects > 0 && <Stat n={projects} label={projects === 1 ? "project" : "projects"} />}',
    '                    <b>{e.label.charAt(0).toUpperCase() + e.label.slice(1)}</b>',
    '                    <small>{ago(e.at)}</small>',
    '      <span>{n}</span>',
    '      <small>{label}</small>',
  ].join("\n"),
};
