/**
 * Camera view drawn with p5 in instance mode: the mirrored video (dimmed),
 * the detected hand landmarks, and optionally the dotted target pose
 * (Gesture Tutorial, fig 4.5) or the up/down axis (volume overlay, fig 4.9).
 */
import { CONNECTIONS } from '../input/hand/landmarks.js';
import { hand as handShape } from '../input/hand/handShape.js';

const BG = [38, 48, 44]; // #26302C
const LINE = [191, 224, 207]; // #BFE0CF
const AXIS = [127, 184, 155]; // #7FB89B
const REJECTED = [226, 196, 156]; // #E2C49C (amber line)

/**
 * mountCameraView(container, {
 *   width, height,
 *   getVideo: () => HTMLVideoElement | null,
 *   getFrame: () => frame | null,     (mirrored video-pixel coordinates)
 *   target: boolean,                  dotted open-palm outline in the middle
 *   axis: boolean,                    vertical arrow for wrist height
 *   video: boolean                    draw the camera image (default true)
 * }) -> Promise<() => void>  (call to remove)
 */
export async function mountCameraView(container, opts) {
  const { width, height, getVideo, getFrame, target = false, axis = false, video: showVideo = true } = opts;
  const { default: P5 } = await import('p5');
  const targetShape = handShape({ x: 320, y: 400, size: 95, pose: 'open' });

  const instance = new P5((p) => {
    p.setup = () => {
      p.createCanvas(width, height);
      p.pixelDensity(Math.min(2, globalThis.devicePixelRatio || 1));
      p.frameRate(30);
    };

    p.draw = () => {
      p.background(...BG);
      const video = getVideo?.();
      const vw = video?.videoWidth || 640;
      const vh = video?.videoHeight || 480;
      // "cover" fit, mirrored so the user's left is on the left
      const scale = Math.max(width / vw, height / vh);
      const ox = (width - vw * scale) / 2;
      const oy = (height - vh * scale) / 2;

      if (showVideo && video && video.readyState >= 2) {
        const ctx = p.drawingContext;
        ctx.save();
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, ox, oy, vw * scale, vh * scale);
        ctx.restore();
        p.noStroke();
        p.fill(...BG, 150);
        p.rect(0, 0, width, height);
      }

      const map = (pt) => [ox + pt.x * scale, oy + pt.y * scale];

      if (target) {
        p.drawingContext.setLineDash([6, 8]);
        p.stroke(...LINE, 90);
        p.strokeWeight(2);
        p.noFill();
        for (const [a, b] of CONNECTIONS) p.line(...map(targetShape.kp[a]), ...map(targetShape.kp[b]));
        p.drawingContext.setLineDash([]);
      }

      if (axis) {
        const x = width * 0.75;
        p.drawingContext.setLineDash([4, 5]);
        p.stroke(...AXIS);
        p.strokeWeight(2);
        p.line(x, height * 0.15, x, height * 0.88);
        p.drawingContext.setLineDash([]);
        p.noFill();
        p.line(x - 6, height * 0.26, x, height * 0.18);
        p.line(x + 6, height * 0.26, x, height * 0.18);
        p.line(x - 6, height * 0.78, x, height * 0.86);
        p.line(x + 6, height * 0.78, x, height * 0.86);
      }

      let frame = getFrame?.();
      let color = LINE;
      // Debug: a hand that was seen but rejected (too small / too low) is drawn in amber.
      if (!frame && opts.getRawFrame) {
        frame = opts.getRawFrame();
        color = REJECTED;
      }
      if (frame) {
        p.stroke(...color);
        p.strokeWeight(target ? 2.5 : 1.5);
        for (const [a, b] of CONNECTIONS) {
          if (frame.kp[a] && frame.kp[b]) p.line(...map(frame.kp[a]), ...map(frame.kp[b]));
        }
        p.noStroke();
        p.fill(255);
        for (const pt of Object.values(frame.kp)) p.circle(...map(pt), target ? 7 : 5);
      }
    };
  }, container);

  return () => instance.remove();
}
