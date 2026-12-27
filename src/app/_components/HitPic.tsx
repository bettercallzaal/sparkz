import Flame from "./Flame";
import SafePic from "./SafePic";
import { smallPicture } from "@/lib/small-picture";

/** A Hearth's picture at reading size; one without a picture shows the flame. */
export default function HitPic({ image }: { image: string | null | undefined }) {
  const src = smallPicture(image ?? null);
  return (
    <span className="hit-pic" aria-hidden>
      {src ? (
        <SafePic src={src}><Flame /></SafePic>
      ) : (
        <Flame />
      )}
    </span>
  );
}
