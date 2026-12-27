import Flame from "./Flame";
import { smallPicture } from "@/lib/small-picture";

/** A Hearth's picture at reading size; one without a picture shows the flame. */
export default function HitPic({ image }: { image: string | null | undefined }) {
  const src = smallPicture(image ?? null);
  return (
    <span className="hit-pic" aria-hidden>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        <Flame />
      )}
    </span>
  );
}
