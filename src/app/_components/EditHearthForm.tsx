"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useViewer } from "@/lib/view-as";
import { canManageHearth } from "@/lib/can-manage";
import { useToast } from "./toast";
import Flame from "./Flame";
import {
  STAGES,
  STAGE_LABEL,
  MAX_ITEMS,
  MAX_ITEM_LENGTH,
  linesToList,
  type Stage,
} from "@/lib/hearth-context";

const LINK_KEYS = [
  "website",
  "github",
  "docs",
  "x",
  "farcaster",
  "discord",
  "bounties",
  "fund",
] as const;
type LinkKey = (typeof LINK_KEYS)[number];
// Matches updateHearthSchema's media cap.
const MAX_MEDIA = 6;
const LINK_LABEL: Record<LinkKey, string> = {
  website: "Website",
  github: "GitHub",
  docs: "Docs",
  x: "X",
  farcaster: "Farcaster",
  discord: "Discord",
  bounties: "Bounties (poidh link)",
  fund: "Fund page (opens on crowdstake.fun, a site run by someone else)",
};

export interface HearthDetails {
  name: string;
  bio: string | null;
  about?: string;
  image?: string;
  tags?: string[];
  links?: Partial<Record<LinkKey, string>>;
  /** Music and video links, one per saved snapshot (doc 2491 PR 2). */
  media?: string[];
  stage?: Stage | null;
  done?: string[];
  needs?: string[];
}

// Edit a Hearth's public details: name, one-line bio, about, picture, tags, links and
// project context (stage, done so far, needs help with).
// Shown to the owner (session FID equals owner_fid) or an admin; the server checks the
// same thing (requireHearthOwner in /api/capsules/update). Pattern credit: Luma's and
// Partiful's edit-your-event page. Links and the picture must be https.
export default function EditHearthForm({
  hearthId,
  ownerFid,
  ownerWallet = null,
  picture = null,
  current,
}: {
  hearthId: string;
  ownerFid: number | null;
  ownerWallet?: string | null;
  /** The picture the Hearth shows now, which may be a built-in one the form does not hold. */
  picture?: string | null;
  current: HearthDetails;
}) {
  const router = useRouter();
  const toast = useToast();
  const viewer = useViewer();
  const [name, setName] = useState(current.name);
  const [bio, setBio] = useState(current.bio ?? "");
  const [about, setAbout] = useState(current.about ?? "");
  const [image, setImage] = useState(current.image ?? "");
  const [tags, setTags] = useState((current.tags ?? []).join(", "));
  const [links, setLinks] = useState<Record<LinkKey, string>>(
    Object.fromEntries(
      LINK_KEYS.map((k) => [k, current.links?.[k] ?? ""])
    ) as Record<LinkKey, string>
  );
  const [stage, setStage] = useState<Stage | "">(current.stage ?? "");
  const [done, setDone] = useState((current.done ?? []).join("\n"));
  const [needs, setNeeds] = useState((current.needs ?? []).join("\n"));
  const [media, setMedia] = useState((current.media ?? []).join("\n"));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  // What the form held when it was opened or last saved, so the save bar can say when
  // something is not saved yet.
  const now = JSON.stringify([name, bio, about, image, tags, links, stage, done, needs, media]);
  const [savedAs, setSavedAs] = useState(now);
  const dirty = now !== savedAs;

  // Upload a picture from the phone or computer: /api/upload with this Hearth's id,
  // which lets the owner (or an admin) upload. The returned public https URL fills the
  // Picture field; Save stores it.
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast("Pictures can be up to 2 MB.", "error");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("hearth_id", hearthId);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (json.ok && typeof json.data?.url === "string") {
        setImage(json.data.url);
        toast("Picture uploaded. Press Save to keep it.", "success");
      } else {
        toast(json.error ?? "Could not upload. Try again.", "error");
      }
    } catch {
      toast("Could not upload. Try again.", "error");
    } finally {
      setUploading(false);
    }
  };

  const canEdit =
    canManageHearth(viewer, ownerFid, ownerWallet);
  if (!canEdit) return null;

  const httpsOk = (u: string) =>
    u.trim() === "" || /^https:\/\/\S+$/.test(u.trim());
  const badUrl = [image, ...Object.values(links)].some((u) => !httpsOk(u));
  const tagList = tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const tooManyTags = tagList.length > 8;
  const doneList = linesToList(done);
  const needsList = linesToList(needs);
  const badContext = [doneList, needsList].some(
    (l) => l.length > MAX_ITEMS || l.some((x) => x.length > MAX_ITEM_LENGTH)
  );
  const mediaList = linesToList(media);
  const badMedia = mediaList.length > MAX_MEDIA || mediaList.some((u) => !/^https:\/\/\S+$/.test(u));
  const invalid = !name.trim() || badUrl || tooManyTags || badContext || badMedia;

  const save = async () => {
    if (invalid) return;
    setBusy(true);
    try {
      const res = await fetch("/api/capsules/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hearth_id: hearthId,
          name: name.trim(),
          bio: bio.trim(),
          about: about.trim(),
          image: image.trim(),
          tags: tagList,
          stage,
          done: doneList,
          needs: needsList,
          media: mediaList,
          links: Object.fromEntries(LINK_KEYS.map((k) => [k, links[k].trim()])),
        }),
      });
      const json = await res.json();
      if (json.ok) {
        toast("Saved.", "success");
        setSavedAs(now);
        router.refresh();
      } else {
        toast(json.error ?? "Could not save. Try again.", "error");
      }
    } catch {
      toast("Could not save. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const input =
    "mt-1 min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent";

  return (
    <section>
      <h2>Page</h2>
      <p className="mt-1 text-sm text-muted">
        What people see on this Hearth&apos;s page.
      </p>
      <div className="edit-grid mt-6">
      <div className="grid gap-5">
        <label className="text-xs text-muted">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            className={input}
          />
        </label>
        <label className="text-xs text-muted">
          One-line bio
          <input
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={280}
            className={input}
          />
        </label>
        <label className="text-xs text-muted">
          About
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            maxLength={4000}
            rows={5}
            className={`${input} min-h-28`}
          />
        </label>
        <label className="text-xs text-muted">
          Picture (upload one, or paste an https link)
          <input
            value={image}
            onChange={(e) => setImage(e.target.value)}
            placeholder="https://..."
            className={input}
          />
        </label>
        <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-md border border-border px-4 text-sm active:bg-white/10">
          {uploading ? "Uploading..." : "Upload a picture"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => upload(e.target.files?.[0])}
          />
        </label>
        <label className="text-xs text-muted">
          Tags (comma separated, up to 8)
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="music, live, zao"
            className={input}
          />
        </label>
        <h3>Where it stands</h3>
        <label className="text-xs text-muted">
          Stage
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value as Stage | "")}
            className={input}
          >
            <option value="">Not set</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Done so far (one per line, up to {MAX_ITEMS})
          <textarea
            value={done}
            onChange={(e) => setDone(e.target.value)}
            rows={3}
            placeholder="First show streamed live"
            className={`${input} min-h-20`}
          />
        </label>
        <label className="text-xs text-muted">
          Needs help with (one per line, up to {MAX_ITEMS})
          <textarea
            value={needs}
            onChange={(e) => setNeeds(e.target.value)}
            rows={3}
            placeholder="A venue for the next show"
            className={`${input} min-h-20`}
          />
        </label>
        <h3>Music, video and links</h3>
        <label className="text-xs text-muted">
          Music and video (one link per line, up to {MAX_MEDIA}). Spotify, YouTube, SoundCloud, Audius, Apple Music, Vimeo, Mixcloud and TikTok play on the page; other links show as a card.
          <textarea
            value={media}
            onChange={(e) => setMedia(e.target.value)}
            rows={3}
            placeholder="https://open.spotify.com/track/..."
            className={`${input} min-h-20`}
          />
          {badMedia ? <span className="mt-1 block text-red-400">Up to {MAX_MEDIA} links, each starting with https://</span> : null}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          {LINK_KEYS.map((k) => (
            <label key={k} className="text-xs text-muted">
              {LINK_LABEL[k]}
              <input
                value={links[k]}
                onChange={(e) => setLinks({ ...links, [k]: e.target.value })}
                placeholder="https://..."
                className={input}
              />
            </label>
          ))}
        </div>
      </div>
      <aside className="edit-look" aria-label="How it will look">
        <small>How it will look</small>
        <div className="edit-card">
          <LookPicture key={image} src={httpsOk(image) && image.trim() ? image.trim() : current.image ? null : picture} />
          <div>
            <b>{name.trim() || "Your Hearth"}</b>
            {bio.trim() && <p>{bio.trim()}</p>}
            {tagList.slice(0, 3).map((t) => <span key={t}>#{t.replace(/^#/, "")}</span>)}
          </div>
        </div>
      </aside>
      </div>
      {badUrl && (
        <p className="mt-2 text-xs text-red-400">
          Links and the picture must start with https://
        </p>
      )}
      {tooManyTags && (
        <p className="mt-2 text-xs text-red-400">Up to 8 tags.</p>
      )}
      {badContext && (
        <p className="mt-2 text-xs text-red-400">
          Done and Needs: up to {MAX_ITEMS} lines each, {MAX_ITEM_LENGTH}{" "}
          characters a line.
        </p>
      )}
      {(dirty || busy) && (
        <div className="set-save" role="status">
          <span>{invalid ? "Fix the red notes to save" : "Not saved yet"}</span>
          <button type="button" onClick={save} disabled={busy || invalid} className="btn-spark disabled:opacity-40">
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
      )}
    </section>
  );
}

function LookPicture({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="set-tile" style={{ margin: 0 }}>
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" onError={() => setBroken(true)} />
      ) : (
        <Flame className="flame-live h-2/5 w-2/5" />
      )}
    </span>
  );
}
