import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Camera, QrCode, ScanFace, ShieldCheck, Sparkles, ArrowRight,
  Cpu, HardDrive, BarChart3, Layers, CheckCircle2, Users,
  Lock, Zap, Star, TrendingUp, Eye, ChevronRight, Download,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';

/* ─── Scroll-reveal hook ─── */
function useScrollReveal() {
  useEffect(() => {
    const selectors = '.sr, .sr-left, .sr-right, .sr-scale';
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('show');
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -50px 0px' }
    );
    const elements = document.querySelectorAll(selectors);
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
}

/* ─── Animated counter ─── */
function Counter({ to, suffix = '' }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || started.current) return;
        started.current = true;
        const duration = 2000;
        const startTime = performance.now();
        const tick = (now: number) => {
          const progress = Math.min((now - startTime) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          el.textContent = Math.round(eased * to).toLocaleString() + suffix;
          if (progress < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.disconnect();
      },
      { threshold: 0.5 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [to, suffix]);
  return <span ref={ref}>0{suffix}</span>;
}

/* ─── Data ─── */
const stats = [
  { label: 'Photos Processed', value: 50000, suffix: '+', icon: Camera,     color: '#6366f1', bg: 'rgba(99,102,241,0.12)' },
  { label: 'Events Served',    value: 1200,  suffix: '+', icon: Star,        color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  { label: 'Match Accuracy',   value: 97,    suffix: '%', icon: TrendingUp,  color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
  { label: 'Avg Search Time',  value: 120,   suffix: 'ms',icon: Zap,         color: '#ef4444', bg: 'rgba(239,68,68,0.12)'  },
];

const steps = [
  {
    num: '01', icon: HardDrive, color: '#6366f1',
    title: 'Organizer Uploads Photos',
    desc: 'Upload hundreds of event photos via drag & drop, ZIP archive, or authorized Google Drive OAuth import. SHA-256 duplicate detection skips already-uploaded files.',
    image: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=700&q=85',
    tags: ['Drag & Drop', 'ZIP Upload', 'Google Drive'],
  },
  {
    num: '02', icon: Cpu, color: '#8b5cf6',
    title: 'Instant Smart Indexing',
    desc: 'EventLens automatically spots every face across solo and group photographs — organizing your entire event gallery quietly in the background.',
    image: 'https://images.unsplash.com/photo-1523580494863-6f3031224c94?w=800&q=85',
    tags: ['Group Photos', 'Fast Processing', 'Quality Check'],
  },
  {
    num: '03', icon: QrCode, color: '#06b6d4',
    title: 'Share the Unique QR Code',
    desc: 'Every event receives its own private, unguessable QR link. Download a crisp PNG or printable PDF poster and display it at the venue.',
    image: 'https://images.unsplash.com/photo-1511578314322-379afb476865?w=800&q=85',
    tags: ['PNG Download', 'PDF Poster', 'One-click Revoke'],
  },
  {
    num: '04', icon: ScanFace, color: '#10b981',
    title: 'Selfie → Instant Gallery',
    desc: 'Guests simply scan the QR code, take or upload a selfie, and instantly view and download every photo they appear in — no app install needed.',
    image: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=800&q=85',
    tags: ['No App Needed', 'Instant Results', 'ZIP Download'],
  },
];

const features = [
  { icon: ScanFace,    color: '#6366f1', title: 'Find Yourself in Seconds',   desc: 'Skip scrolling through thousands of photos. Upload one clear selfie and discover every moment you were part of.' },
  { icon: ShieldCheck, color: '#8b5cf6', title: 'Private Event Isolation',    desc: 'Every organizer sees only their own events, and every QR code searches only that single event gallery.' },
  { icon: QrCode,      color: '#06b6d4', title: 'Unique QR Per Event',        desc: 'Generate, print, activate, deactivate, or regenerate unique event QR posters anytime with live scan counts.' },
  { icon: Lock,        color: '#10b981', title: 'Public or Passcode Access',  desc: 'Keep college fests open to QR visitors, or lock internal department events with a hashed organizer passcode.' },
  { icon: BarChart3,   color: '#f59e0b', title: 'Organize Effortlessly',      desc: 'Automatic duplicate detection, blur warnings, event analytics, and clean gallery management in one place.' },
  { icon: Layers,      color: '#ef4444', title: 'Works on Every Device',      desc: 'Designed for phones, tablets, laptops, and desktops with instant camera capture and one-click ZIP downloads.' },
];

const testimonials = [
  { name: 'Priya Reddy',   role: 'Event Organizer — MLRIT',       stars: 5, text: 'Students found their photos in under 2 seconds. The QR workflow is seamless. Best event tech we have ever used.', avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=80&q=80' },
  { name: 'Arjun Sharma',  role: 'CSE Student — Annual Fest',     stars: 5, text: 'Uploaded one selfie and instantly got all 14 photos I appeared in from thousands. Zero login required. Incredible!', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=80&q=80' },
  { name: 'Dr. K. Nair',   role: 'Faculty — Tech Summit',         stars: 5, text: 'The DMML analytics dashboard is perfect for academic demos. KNN vs brute-force benchmark is genuinely impressive.', avatar: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=80&q=80' },
];

const galleryImgs = [
  'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=500&q=80',
  'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=500&q=80',
  'https://images.unsplash.com/photo-1523580494863-6f3031224c94?w=500&q=80',
  'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=500&q=80',
  'https://images.unsplash.com/photo-1511578314322-379afb476865?w=500&q=80',
  'https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?w=500&q=80',
];

const techTags = [
  '🎉 College Fests & Cultural Nights', '📸 Instant Selfie Photo Finder', '📲 Unique QR Code Per Event',
  '📦 One-Click ZIP Downloads', '🔒 Private & Passcode Protected', '🎓 Graduation & Farewells',
  '💍 Weddings & Celebrations', '⚡ Zero Selfie Storage', '📱 Works on Any Smartphone',
  '🎤 Tech Summits & Conferences', '🛡️ Organizer Privacy Isolation', '✨ Your Memories in Seconds',
];

/* ═══════════════════════════════════════════════════════ */
export function LandingPage() {
  useScrollReveal();

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ background: '#09090b', color: '#f1f5f9' }}>
      <Navbar />

      {/* ══════════════ HERO ══════════════ */}
      <section className="relative min-h-screen flex items-center pt-16">

        {/* Background orbs */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="anim-orb-1 absolute -top-32 -left-32 w-[600px] h-[600px] rounded-full opacity-25"
            style={{ background: 'radial-gradient(circle, #6366f1 0%, transparent 70%)' }} />
          <div className="anim-orb-2 absolute -bottom-32 -right-32 w-[500px] h-[500px] rounded-full opacity-20"
            style={{ background: 'radial-gradient(circle, #818cf8 0%, transparent 70%)' }} />
          <div className="anim-orb-3 absolute top-1/2 left-1/2 w-[300px] h-[300px] rounded-full opacity-10"
            style={{ background: 'radial-gradient(circle, #c7d2fe 0%, transparent 70%)' }} />
          {/* Grid */}
          <div className="absolute inset-0"
            style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)', backgroundSize: '64px 64px', opacity: 1 }} />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 w-full py-20">
          <div className="grid lg:grid-cols-2 gap-14 items-center">

            {/* ── Left ── */}
            <motion.div className="space-y-7"
              initial={{ opacity: 0, y: 32 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>

              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold tracking-wide"
                style={{ background: 'rgba(99,102,241,0.14)', border: '1px solid rgba(99,102,241,0.3)', color: '#a5b4fc' }}>
                <Sparkles className="w-3.5 h-3.5" />
                AI Face Recognition · QR Access · DMML Analytics
              </span>

              <h1 className="text-3xl sm:text-5xl lg:text-6xl xl:text-7xl font-display font-extrabold leading-[1.06] tracking-tight">
                Your Event<br />Memories,{' '}
                <span className="text-shimmer">One QR Code</span><br />Away.
              </h1>

              <p className="text-lg text-zinc-400 max-w-lg leading-relaxed">
                Thousands of event photos. One selfie. Real computer vision and DMML algorithms
                surface every moment you were part of — in milliseconds.
              </p>

              <div className="flex flex-wrap gap-4">
                <Link to="/admin/login" className="btn-xl">
                  <Camera className="w-5 h-5" />
                  Organizer Portal
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <a href="#how-it-works" className="btn-xl-ghost">
                  How It Works
                  <ChevronRight className="w-4 h-4" />
                </a>
              </div>

              <div className="flex items-center gap-2 text-sm text-zinc-500">
                <div className="w-2 h-2 rounded-full bg-emerald-400" style={{ boxShadow: '0 0 6px #34d399' }} />
                Students — scan your event QR code with phone camera. No account needed.
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                {[
                  ['YuNet + SFace', '#818cf8'],
                  ['Zero Selfie Storage', '#34d399'],
                  ['KNN & K-Means', '#38bdf8'],
                ].map(([label, color]) => (
                  <span key={label} className="flex items-center gap-1.5 text-xs text-zinc-400">
                    <CheckCircle2 className="w-4 h-4" style={{ color }} />
                    {label}
                  </span>
                ))}
              </div>
            </motion.div>

            {/* ── Right — floating UI mockup ── */}
            <motion.div className="relative h-[460px] hidden lg:block"
              initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.8, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}>

              {/* Main card */}
              <div className="anim-float absolute inset-x-0 top-0 glow-card p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <p className="text-xs font-semibold" style={{ color: '#818cf8' }}>Annual Day 2026 · Live Search</p>
                    <p className="text-sm font-bold text-white mt-0.5">3 matches found in 94 ms</p>
                  </div>
                  <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                    style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.3)', color: '#6ee7b7' }}>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" style={{ boxShadow: '0 0 4px #34d399' }} />
                    KNN Active
                  </span>
                </div>

                {/* Photo thumbnails with scan beam */}
                <div className="scan-wrap grid grid-cols-3 gap-2 rounded-xl overflow-hidden">
                  <div className="scan-line" />
                  {galleryImgs.slice(0, 3).map((src, i) => (
                    <div key={i} className="relative h-28 rounded-xl overflow-hidden group">
                      <img src={src} alt="" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                      {i === 1 && (
                        <div className="absolute inset-0 rounded-xl"
                          style={{ boxShadow: 'inset 0 0 0 2px #818cf8', background: 'rgba(99,102,241,0.08)' }} />
                      )}
                      <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold"
                        style={{ background: 'rgba(0,0,0,0.75)', color: '#a5b4fc' }}>
                        {(0.78 + i * 0.07).toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between mt-3 pt-3 text-xs text-zinc-500"
                  style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <span>opencv-yunet-sface · 128-D</span>
                  <span style={{ color: '#818cf8', fontWeight: 600 }}>Cosine ≥ 0.42</span>
                </div>
              </div>

              {/* Speed chip */}
              <div className="anim-float2 absolute -bottom-2 -right-2 p-4 rounded-2xl"
                style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)', backdropFilter: 'blur(12px)' }}>
                <p className="text-[10px] text-zinc-500 mb-1">Search Latency</p>
                <p className="text-2xl font-display font-black text-white">94<span className="text-sm font-normal text-zinc-400 ml-1">ms</span></p>
                <div className="mt-2 h-1.5 w-32 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                  <motion.div className="h-full rounded-full"
                    style={{ background: 'linear-gradient(90deg, #10b981, #34d399)' }}
                    initial={{ width: 0 }} animate={{ width: '78%' }}
                    transition={{ delay: 1.2, duration: 1.2, ease: 'easeOut' }} />
                </div>
              </div>

              {/* Scan count chip */}
              <div className="anim-float absolute -bottom-2 left-2 p-4 rounded-2xl"
                style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)', backdropFilter: 'blur(12px)' }}>
                <p className="text-[10px] text-zinc-500 mb-1">QR Scans Today</p>
                <p className="text-2xl font-display font-black text-white"><Counter to={1247} /></p>
                <p className="text-[10px] mt-1" style={{ color: '#6ee7b7' }}>↑ 23% from yesterday</p>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Scroll indicator */}
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-zinc-600">
          <span className="text-xs tracking-widest uppercase">Scroll</span>
          <div className="w-5 h-9 rounded-full flex items-start justify-center p-1.5"
            style={{ border: '1px solid rgba(255,255,255,0.1)' }}>
            <motion.div className="w-1.5 h-1.5 rounded-full bg-brand-400"
              animate={{ y: [0, 14, 0] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }} />
          </div>
        </div>
      </section>

      {/* ══════════════ TICKER ══════════════ */}
      <div className="relative overflow-hidden py-4" style={{ background: 'rgba(255,255,255,0.025)', borderTop: '1px solid rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div className="anim-ticker flex gap-10 whitespace-nowrap w-max">
          {[...techTags, ...techTags].map((t, i) => (
            <span key={i} className="text-sm text-zinc-500 font-medium flex items-center gap-2 shrink-0">
              <span className="w-1 h-1 rounded-full" style={{ background: '#6366f1' }} />
              {t}
            </span>
          ))}
        </div>
      </div>

      {/* ══════════════ STATS ══════════════ */}
      <section className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-8 lg:px-10 w-full">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {stats.map((s, i) => (
            <div key={s.label} className={`stat-card sr sr-d${i + 1}`}>
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl mx-auto flex items-center justify-center mb-3 sm:mb-4"
                style={{ background: s.bg }}>
                <s.icon className="w-4 h-4 sm:w-5 sm:h-5" style={{ color: s.color }} />
              </div>
              <p className="text-lg sm:text-3xl lg:text-4xl font-display font-extrabold text-white tracking-tight leading-tight">
                <Counter to={s.value} suffix={s.suffix} />
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-500 mt-1.5 sm:mt-2 font-medium leading-snug">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* separator */}
      <div className="section-sep my-2" />

      {/* ══════════════ HOW IT WORKS ══════════════ */}
      <section id="how-it-works" className="py-20 max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 w-full">

        <div className="text-center mb-14 sr">
          <span className="text-xs font-bold uppercase tracking-widest mb-3 block" style={{ color: '#818cf8' }}>
            How It Works
          </span>
          <h2 className="text-2xl sm:text-4xl lg:text-5xl font-display font-extrabold text-white">
            Four Steps to Your Memories
          </h2>
          <p className="text-zinc-400 mt-3 max-w-lg mx-auto">
            From upload to instant personal gallery — the entire pipeline runs in seconds.
          </p>
        </div>

        <div className="space-y-20">
          {steps.map((s, i) => (
            <div key={s.num}
              className={`grid lg:grid-cols-2 gap-12 items-center ${i % 2 === 1 ? 'lg:[direction:rtl]' : ''}`}>

              {/* Text side */}
              <div className={`space-y-5 ${i % 2 === 1 ? 'sr-right [direction:ltr]' : 'sr-left'}`}
                style={{ transitionDelay: `${80}ms` }}>
                <div className="flex items-center gap-4">
                  <div className="step-num">{s.num}</div>
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center"
                    style={{ background: `${s.color}18` }}>
                    <s.icon className="w-5 h-5" style={{ color: s.color }} />
                  </div>
                </div>
                <h3 className="text-2xl sm:text-3xl font-display font-bold text-white">{s.title}</h3>
                <p className="text-zinc-400 leading-relaxed text-base">{s.desc}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {s.tags.map((tag) => (
                    <span key={tag} className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                      style={{ background: `${s.color}12`, border: `1px solid ${s.color}28`, color: s.color }}>
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Image side */}
              <div className={`${i % 2 === 1 ? 'sr-left [direction:ltr]' : 'sr-right'}`}
                style={{ transitionDelay: '160ms' }}>
                <div className="relative rounded-2xl overflow-hidden aspect-[16/10] group">
                  <img src={s.image} alt={s.title}
                    className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" />
                  <div className="absolute inset-0"
                    style={{ background: 'linear-gradient(to br, rgba(0,0,0,0.3), transparent, rgba(0,0,0,0.5))' }} />
                  {/* Badge */}
                  <div className="absolute bottom-4 left-4 px-4 py-2.5 rounded-xl"
                    style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <p className="text-xs text-zinc-400">Step {s.num}</p>
                    <p className="text-sm font-bold text-white">{s.title}</p>
                  </div>
                  {/* Hover ring */}
                  <div className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                    style={{ boxShadow: `inset 0 0 0 2px ${s.color}60` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="section-sep my-2" />

      {/* ══════════════ FEATURES ══════════════ */}
      <section id="features" className="py-20 w-full"
        style={{ background: 'rgba(255,255,255,0.015)', borderTop: '1px solid rgba(255,255,255,0.04)', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10">

          <div className="text-center mb-12 sr">
            <span className="text-xs font-bold uppercase tracking-widest mb-3 block" style={{ color: '#818cf8' }}>
              Platform Features
            </span>
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-display font-extrabold text-white">
              Built for Real Events &amp; Academic Rigor
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map((f, i) => (
              <div key={f.title}
                className={`glow-card p-7 space-y-4 sr sr-d${(i % 3) + 1}`}>
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center"
                  style={{ background: `${f.color}14` }}>
                  <f.icon className="w-6 h-6" style={{ color: f.color }} />
                </div>
                <h3 className="text-lg font-display font-bold text-white">{f.title}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{f.desc}</p>
                <div className="flex items-center gap-1 text-xs font-semibold pt-1" style={{ color: f.color }}>
                  Learn more <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════ WHY EVENTLENS SECTION ══════════════ */}
      <section id="dmml" className="py-20 max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 w-full">
        <div className="grid lg:grid-cols-2 gap-14 items-center">

          {/* Left */}
          <div className="sr-left space-y-6">
            <span className="text-xs font-bold uppercase tracking-widest block" style={{ color: '#818cf8' }}>
              Why Choose EventLens
            </span>
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-display font-extrabold text-white">
              Made for Real Events.<br />
              <span className="text-grad">Built for Every Guest.</span>
            </h2>
            <p className="text-zinc-400 leading-relaxed">
              Whether it is a 2,000-student college fest, a farewell night, or a family wedding,
              EventLens turns scattered camera rolls into instant, private personal memories —
              with zero effort for your attendees.
            </p>
            <div className="space-y-3">
              {[
                { label: 'No App Downloads',     desc: 'Open the event straight from your phone camera QR scan', color: '#6366f1' },
                { label: 'No Endless Scrolling', desc: 'Upload one selfie and skip hunting through thousands of pictures', color: '#8b5cf6' },
                { label: 'Complete Privacy',     desc: 'Your selfie is discarded immediately, and every organizer owns only their events', color: '#06b6d4' },
                { label: 'Effortless Sharing',   desc: 'Download single favorites or your entire collection in one ZIP file', color: '#10b981' },
              ].map((item) => (
                <div key={item.label} className="flex items-start gap-3 p-4 rounded-xl"
                  style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div className="w-2 h-2 rounded-full mt-1.5 shrink-0" style={{ background: item.color }} />
                  <div>
                    <span className="text-sm font-bold text-white">{item.label}: </span>
                    <span className="text-sm text-zinc-400">{item.desc}</span>
                  </div>
                </div>
              ))}
            </div>
            <Link to="/admin/login" className="btn-xl inline-flex">
              Host Your Event Free <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Right */}
          <div className="sr-right grid grid-cols-2 gap-3 sm:gap-4">
            {[
              { label: 'Access',     value: '1 Scan',  sub: 'Unique QR code',    color: '#6366f1', icon: QrCode },
              { label: 'Experience', value: '1 Selfie', sub: 'No guest login',   color: '#8b5cf6', icon: ScanFace },
              { label: 'Security',   value: 'Private', sub: 'Passcode option',   color: '#06b6d4', icon: Lock },
              { label: 'Delivery',   value: 'ZIP',     sub: 'Instant downloads', color: '#10b981', icon: Layers },
              { label: 'Events',     value: 'Any Size', sub: 'Fests & weddings', color: '#f59e0b', icon: TrendingUp },
              { label: 'Privacy',    value: 'Zero',    sub: 'Selfie retention',  color: '#ef4444', icon: ShieldCheck },
            ].map((card, i) => (
              <div key={card.label}
                className={`glow-card p-4 sm:p-5 text-center min-w-0 sr sr-d${(i % 3) + 1}`}>
                <div className="w-10 h-10 rounded-xl mx-auto flex items-center justify-center mb-3"
                  style={{ background: `${card.color}14` }}>
                  <card.icon className="w-5 h-5" style={{ color: card.color }} />
                </div>
                <p className="text-xs text-zinc-500 mb-1">{card.label}</p>
                <p className="text-lg sm:text-2xl font-display font-extrabold text-white">{card.value}</p>
                <p className="text-[11px] text-zinc-500 mt-1">{card.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════ GALLERY STRIP ══════════════ */}
      <section className="py-14 overflow-hidden"
        style={{ background: 'rgba(255,255,255,0.015)', borderTop: '1px solid rgba(255,255,255,0.04)', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 text-center mb-8 sr">
          <h2 className="text-3xl sm:text-4xl font-display font-extrabold text-white">
            Events That Trust EventLens
          </h2>
          <p className="text-zinc-400 mt-2 text-sm">College fests · Tech summits · Cultural nights · Sports days</p>
        </div>

        <div className="flex gap-5 overflow-hidden">
          <div className="anim-ticker flex gap-5 shrink-0 w-max">
            {[...galleryImgs, ...galleryImgs, ...galleryImgs].map((src, i) => (
              <div key={i} className="relative w-72 h-48 rounded-2xl overflow-hidden shrink-0 group">
                <img src={src} alt="" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.75), transparent)' }} />
                <div className="absolute bottom-3 left-3 opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="text-xs font-semibold text-white px-2.5 py-1 rounded-lg"
                    style={{ background: 'rgba(0,0,0,0.6)' }}>
                    {['Annual Fest','College Night','Tech Summit','Sports Day','Cultural Eve','Graduation'][i % 6]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════ TESTIMONIALS ══════════════ */}
      <section className="py-20 max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 w-full">
        <div className="text-center mb-12 sr">
          <span className="text-xs font-bold uppercase tracking-widest mb-3 block" style={{ color: '#818cf8' }}>
            What People Say
          </span>
          <h2 className="text-4xl sm:text-5xl font-display font-extrabold text-white">
            Loved by Organizers &amp; Attendees
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {testimonials.map((t, i) => (
            <div key={t.name}
              className={`glow-card p-7 flex flex-col space-y-5 sr sr-d${i + 1}`}>
              <div className="flex gap-1">
                {Array.from({ length: t.stars }).map((_, j) => (
                  <Star key={j} className="w-4 h-4" style={{ color: '#fbbf24', fill: '#fbbf24' }} />
                ))}
              </div>
              <p className="text-zinc-300 leading-relaxed flex-1 text-sm">"{t.text}"</p>
              <div className="flex items-center gap-3 pt-3"
                style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                <img src={t.avatar} alt={t.name}
                  className="w-11 h-11 rounded-full object-cover"
                  style={{ border: '2px solid rgba(99,102,241,0.4)' }} />
                <div>
                  <p className="text-sm font-bold text-white">{t.name}</p>
                  <p className="text-xs text-zinc-500">{t.role}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ══════════════ FINAL CTA ══════════════ */}
      <section className="py-20 px-5 sm:px-8 lg:px-10">
        <div className="max-w-4xl mx-auto sr-scale">
          <div className="relative rounded-3xl overflow-hidden p-12 sm:p-16 text-center space-y-6"
            style={{
              background: 'linear-gradient(135deg, rgba(99,102,241,0.18) 0%, rgba(79,70,229,0.12) 50%, rgba(99,102,241,0.08) 100%)',
              border: '1px solid rgba(99,102,241,0.3)',
            }}>

            {/* Background glow */}
            <div className="anim-orb-1 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 rounded-full pointer-events-none opacity-20"
              style={{ background: 'radial-gradient(circle, #6366f1, transparent 70%)' }} />

            <div className="relative z-10 space-y-6">
              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold"
                style={{ background: 'rgba(99,102,241,0.14)', border: '1px solid rgba(99,102,241,0.3)', color: '#a5b4fc' }}>
                <Sparkles className="w-3.5 h-3.5" />
                Ready for your CSE demo? Start free today.
              </span>

              <h2 className="text-4xl sm:text-5xl font-display font-extrabold text-white">
                Run Your First Event<br />in Minutes
              </h2>

              <p className="text-zinc-400 max-w-lg mx-auto leading-relaxed">
                Create an event, upload photos, share the QR. Attendees find their memories
                with one selfie — no student account required.
              </p>

              <div className="flex flex-wrap justify-center gap-4 pt-2">
                <Link to="/admin/register" className="btn-xl">
                  <Sparkles className="w-5 h-5" />
                  Create Your First Event
                </Link>
                <Link to="/admin/login" className="btn-xl-ghost">
                  Sign In as Organizer
                </Link>
              </div>

              <p className="text-xs text-zinc-600">
                Students — just scan the QR code your organizer shares. Zero login. Zero friction.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════ FOOTER ══════════════ */}
      <footer className="py-14 px-5 sm:px-8 lg:px-10"
        style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(255,255,255,0.01)' }}>
        <div className="max-w-7xl mx-auto grid md:grid-cols-3 gap-10">
          <div className="md:col-span-1 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg,#6366f1,#4f46e5)' }}>
                <ScanFace className="w-5 h-5 text-white" />
              </div>
              <span className="text-lg font-display font-extrabold text-white">EventLens</span>
            </div>
            <p className="text-sm text-zinc-500 leading-relaxed">
              Your Memories, One QR Code Away. Real face recognition, real DMML, real privacy.
            </p>
            <p className="text-xs text-zinc-600">Powered by FastAPI · OpenCV · Scikit-learn · React</p>
          </div>

          <div>
            <h4 className="text-sm font-bold text-white mb-4">Platform</h4>
            <ul className="space-y-2.5 text-sm text-zinc-500">
              <li><Link to="/admin/login" className="hover:text-brand-400 transition-colors">Organizer Portal</Link></li>
              <li><Link to="/admin/register" className="hover:text-brand-400 transition-colors">Create Account</Link></li>
              <li><a href="#how-it-works" className="hover:text-brand-400 transition-colors">How QR Access Works</a></li>
              <li><a href="#dmml" className="hover:text-brand-400 transition-colors">DMML Analytics</a></li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-bold text-white mb-4">Privacy &amp; Trust</h4>
            <ul className="space-y-2.5 text-sm text-zinc-500">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" /> Selfies processed in memory &amp; deleted</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" /> Explicit biometric consent required</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" /> Event-isolated DMML search</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" /> HMAC signed download URLs</li>
            </ul>
          </div>
        </div>

        <div className="max-w-7xl mx-auto mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-600"
          style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <span>© {new Date().getFullYear()} EventLens. Built for academic &amp; real-world excellence.</span>
          <span style={{ color: '#4f46e5' }}>YuNet · SFace · KNN · K-Means · FastAPI</span>
        </div>
      </footer>
    </div>
  );
}
