// Small copies of Hearth pictures that weigh up to 2.4 MB each, for pages that show many at
// once (Home and Explore). Keyed by the exact address of the original, so when an owner
// uploads a new picture this list no longer matches and the new one shows as it is.
const SMALL: Readonly<Record<string, string>> = {
  "https://imagedelivery.net/BXluQx4ige9GuW0Ia56BHw/c7a54ccc-9707-4516-8e4c-7181d1bc7c00/original":
    "/hearths/small/iman-afrikah.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/7ROO7H%20%20Based/7ROO7H%20Based%20(1).png":
    "/hearths/small/7roo7h.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/Santana/Santana%20(1).png":
    "/hearths/small/santana.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/NDA/NDA%20(1).png":
    "/hearths/small/nda.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/PRP/PRP%20(2).png":
    "/hearths/small/prp.webp",
  "https://wsjhbfmzbonxmxaaassu.supabase.co/storage/v1/object/public/avaters/35dc9b92-2eee-4b01-8ff3-836cf44d93f4/1772082592989-_dsc1844.JPG":
    "/hearths/small/denajah.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/Sanchy/Sanchy%20(1).png":
    "/hearths/small/sanchy.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/FAITH/Faith%20(2).png":
    "/hearths/small/faith.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/Sammie.png":
    "/hearths/small/sammie.webp",
  "https://pub-221dc60ecc5143e3b28d9d2bfa2cbee0.r2.dev/JMN.png":
    "/hearths/small/jmn.webp",
  "https://wsjhbfmzbonxmxaaassu.supabase.co/storage/v1/object/public/avaters/avatar_url-1138c5e6-763e-4bf1-b02c-43f42acc67fd-1789178252439.jpg":
    "/hearths/small/n3m3sis.webp",
  "https://pub-5fd2a57c2a844bae8760c14d53b2cce6.r2.dev/visuals/75a28e4f-2827-4e75-b9cc-5d89891bb3b5/06f9fa93-b9e4-46d5-8f13-a99f2f03b62c/t3rnnn-pfp.jpg":
    "/hearths/small/t3rnnn.webp",
  "https://wsjhbfmzbonxmxaaassu.supabase.co/storage/v1/object/public/avaters/avatar_url-82d54bd1-d9da-4848-b319-684fdb489e3b-1789299670524.jpg":
    "/hearths/small/gesd1.webp",
  "https://pub-5fd2a57c2a844bae8760c14d53b2cce6.r2.dev/visuals/07af5dc9-478e-46e6-95af-67174cfedcfc/8db97f7f-9a39-492d-89db-43afc31ab51e/t-raw-pfp.jpg":
    "/hearths/small/t-raw.webp",
  "https://pub-5fd2a57c2a844bae8760c14d53b2cce6.r2.dev/visuals/9bd6bf2e-8a3e-4281-a3d2-2d9bf801d23f/e64e6e21-163c-4227-aacd-2b6eae8361fa/yung-k.i.m.o.w-pfp.jpg":
    "/hearths/small/yung-kimow.webp",
  "https://pub-5fd2a57c2a844bae8760c14d53b2cce6.r2.dev/visuals/2b5d0ffb-bd80-4e6e-9f6f-8036facf20aa/7a3ef0fe-0885-49c8-965d-eb6244f33e2f/c3ddc3ssion-pfp.jpg":
    "/hearths/small/c3ddc3ssion.webp",
  "https://jnlh9i8kujmkkgaw.public.blob.vercel-storage.com/empire-logos/ae2cda34-0fb8-4f87-b333-7fe8aac4cd59.webp":
    "/hearths/small/wavewarz-africa.webp",
  "https://aquamarine-hidden-peafowl-945.mypinata.cloud/ipfs/bafybeibcjnzmmvybxzlrkxav4swybsogkottpr6yxw6milqcvbyk5sqcs4":
    "/hearths/small/zabal.webp",
  "https://imagedelivery.net/Jdikl5mtCqTt4eK2PPpTlA/f15095cd-4a5f-49ad-353e-3a3055ff0300/public":
    "/hearths/small/zabal-gamez.webp",
  "/hearths/coc-concertz.jpeg":
    "/hearths/small/coc-concertz.webp",
  "/brand/sparkz-logo.png":
    "/hearths/small/sparkz.webp",
  "https://jnlh9i8kujmkkgaw.public.blob.vercel-storage.com/empire-logos/d374c810-2d73-4fd1-94b0-1eaa89765abb.png":
    "/hearths/small/dj-zao.webp",
  "https://jnlh9i8kujmkkgaw.public.blob.vercel-storage.com/empire-logos/cfc0da80-f12b-424f-8c80-31519ee0560f.png":
    "/hearths/small/zao-music.webp",
  "https://jnlh9i8kujmkkgaw.public.blob.vercel-storage.com/empire-logos/a9721a6c-e6d0-46ad-b1df-f1942c11f77a.png":
    "/hearths/small/zao-newsletter.webp",
  "/hearths/zao-fractal.png":
    "/hearths/small/zao-fractal.webp",
  "/hearths/snapback.png":
    "/hearths/small/snapback.webp",
  "/hearths/songchainn.png":
    "/hearths/small/songchainn.webp",
  "/hearths/zao-devz.png":
    "/hearths/small/zao-devz.webp",
  "/hearths/zao-festivals.png":
    "/hearths/small/zao-festivals.webp",
};

export function smallPicture(url: string | null): string | null {
  return url && Object.hasOwn(SMALL, url) ? SMALL[url] : url;
}

// Width over height of the small copies that are not square, so a frame can be the picture's own
// shape. Any other picture gets a square frame and is shown whole inside it.
const TALL: Readonly<Record<string, number>> = {
  "/hearths/small/7roo7h.webp": 0.667,
  "/hearths/small/jmn.webp": 0.667,
  "/hearths/small/nda.webp": 0.667,
  "/hearths/small/prp.webp": 0.667,
  "/hearths/small/sammie.webp": 0.667,
  "/hearths/small/santana.webp": 0.667,
  "/hearths/small/faith.webp": 0.739,
};
export const pictureShape = (src: string | null): number => (src && TALL[src]) || 1;
