import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import '../styles/particles.css';

const PARTICLE_COUNT = 36;

export default function ParticleBackground() {
  const prefersReducedMotion = useReducedMotion();

  const particles = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
        id: i,
        left: `${Math.random() * 100}%`,
        top: `${Math.random() * 100}%`,
        dx: (Math.random() - 0.5) * 80,
        dy: (Math.random() - 0.5) * 80,
        baseOpacity: 0.15 + Math.random() * 0.4,
        duration: 16 + Math.random() * 18,
      })),
    []
  );

  return (
    <div className="particles-container" aria-hidden="true">
      {particles.map((p) => (
        <motion.div
          key={p.id}
          className="particle"
          style={{ left: p.left, top: p.top }}
          initial={{ opacity: p.baseOpacity, x: 0, y: 0 }}
          animate={
            prefersReducedMotion
              ? { opacity: p.baseOpacity }
              : {
                  x: [0, p.dx, 0],
                  y: [0, p.dy, 0],
                  opacity: [p.baseOpacity, Math.min(0.8, p.baseOpacity + 0.25), p.baseOpacity],
                }
          }
          transition={{
            duration: p.duration,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
}
