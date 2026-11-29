// One critically damped step with the actual frame interval. Cap long gaps so
// a delayed scroll sample cannot consume the entire transition in one frame.
export function advanceScrollMotion(motion, target, now, rate) {
  const dt = Math.min(0.025, Math.max(0, (now - (motion.lastTime ?? now - 1000 / 60)) / 1000));
  const error = motion.position - target;
  const velocity = motion.velocity * error > 0 ? 0 : motion.velocity;
  const spring = velocity + rate * error;
  const decay = Math.exp(-rate * dt);
  motion.position = target + (error + spring * dt) * decay;
  motion.velocity = (velocity - rate * spring * dt) * decay;
  motion.lastTime = now;
}
