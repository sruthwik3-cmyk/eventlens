import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Camera,
  QrCode,
  ScanFace,
  Download,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Cpu,
  HardDrive,
  BarChart3,
  Layers,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';

const steps = [
  {
    num: '01',
    icon: HardDrive,
    title: 'Import Event Photos',
    desc: 'Organizers upload thousands of photos directly, via ZIP archive, or through authorized Google Drive OAuth.',
  },
  {
    num: '02',
    icon: Cpu,
    title: 'Extract Face Embeddings',
    desc: 'Deep-learning YuNet detects and aligns faces; SFace extracts L2-normalized 128-D embeddings securely.',
  },
  {
    num: '03',
    icon: QrCode,
    title: 'Share Unique Event QR',
    desc: 'Every event automatically generates a permanent, unguessable QR code downloadable in high-res PNG or PDF.',
  },
  {
    num: '04',
    icon: ScanFace,
    title: 'Selfie & Instant Match',
    desc: 'Attendees scan, consent, upload a selfie, and KNN + Cosine Similarity return every photo they appear in.',
  },
];

const features = [
  {
    icon: ScanFace,
    title: 'Real Face Recognition Pipeline',
    desc: 'Powered by OpenCV YuNet 5-landmark detection and SFace neural embeddings (with InsightFace ArcFace plug-in support).',
  },
  {
    icon: BarChart3,
    title: 'Transparent DMML Core',
    desc: 'Built-in KNN nearest-neighbor search, exact Cosine Similarity scoring, K-Means clustering, and confusion-matrix evaluation.',
  },
  {
    icon: QrCode,
    title: 'Automatic QR Generation',
    desc: 'Instant collision-resistant event URLs converted to printable QR posters — regenerate or revoke access in one click.',
  },
  {
    icon: ShieldCheck,
    title: 'Privacy-First Biometrics',
    desc: 'Selfies are processed strictly in memory and discarded immediately. Explicit consent is enforced before every search.',
  },
  {
    icon: Download,
    title: 'One-Click ZIP Downloads',
    desc: 'Browse matched memories in a responsive lightbox gallery and download individual shots or all photos as a ZIP archive.',
  },
  {
    icon: Layers,
    title: 'Real-Time Progress Updates',
    desc: 'Live WebSocket streams track batch uploads, face detection progress, and search completion without refreshing.',
  },
];

const eventTypes = [
  'College Fests',
  'Cultural Nights',
  'Graduation & Farewells',
  'Weddings & Receptions',
  'Tech Summits',
  'Sports Tournaments',
];

export function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#09090b]">
      <Navbar />

      {/* HERO */}
      <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] rounded-full bg-brand-600/15 dark:bg-brand-600/12 blur-[120px]" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold bg-brand-50 dark:bg-brand-500/10 text-brand-700 dark:text-brand-300 border border-brand-200/80 dark:border-brand-500/20">
              <Sparkles className="w-3.5 h-3.5" />
              AI Face Recognition · QR Access · DMML Analytics
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-display font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]">
              Your Event Memories,{' '}
              <span className="bg-gradient-to-r from-brand-500 via-indigo-400 to-sky-400 bg-clip-text text-transparent">
                Just One Selfie Away.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-zinc-400 max-w-xl leading-relaxed">
              Thousands of event photographs. One simple selfie. Scan your event QR code and let
              real computer vision and DMML algorithms uncover every moment you were part of.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/events" className="btn-primary text-sm sm:text-base px-6 py-3">
                <Camera className="w-4 h-4" />
                Find My Photos
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/admin/login" className="btn-secondary text-sm sm:text-base px-6 py-3">
                Organizer Portal
              </Link>
            </div>

            <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> YuNet + SFace Embeddings</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Zero Selfie Storage</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Scikit-learn KNN & K-Means</span>
            </div>
          </motion.div>

          {/* Editorial visual mock */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="lg:col-span-5"
          >
            <div className="card-surface p-5 space-y-4 relative overflow-hidden">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-brand-600 dark:text-brand-400">Live Workflow Preview</p>
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-white">Scan → Selfie → Instant Gallery</h3>
                </div>
                <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-500/10 flex items-center justify-center text-brand-600 dark:text-brand-400">
                  <ScanFace className="w-5 h-5" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <img
                  src="https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=400&q=80"
                  alt="Conference crowd"
                  className="rounded-xl h-28 w-full object-cover"
                />
                <img
                  src="https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=400&q=80"
                  alt="Festival lights"
                  className="rounded-xl h-28 w-full object-cover"
                />
                <img
                  src="https://images.unsplash.com/photo-1523580494863-6f3031224c94?w=400&q=80"
                  alt="Campus event"
                  className="rounded-xl h-28 w-full object-cover"
                />
              </div>

              <div className="rounded-xl bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Unique Event QR Active</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Cosine metric · L2-normalized vectors</p>
                  </div>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  Live
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* EVENT TYPES */}
      <section className="py-6 border-y border-slate-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-950/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium text-slate-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-zinc-200 font-semibold">
            <Users className="w-4 h-4 text-brand-500" /> Built for:
          </span>
          {eventTypes.map((t) => (
            <span key={t} className="px-3 py-1 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800">
              {t}
            </span>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">How It Works</p>
          <h2 className="text-3xl sm:text-4xl font-display font-bold text-slate-900 dark:text-white">
            From Event Upload to Personal Gallery
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-zinc-400">
            Four seamless steps connect event photographers with every student and attendee via QR code.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {steps.map((s, i) => (
            <motion.div
              key={s.num}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className="card-surface p-6 space-y-4 hover:border-brand-500/40 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center">
                  <s.icon className="w-5 h-5" />
                </div>
                <span className="font-display font-bold text-2xl text-slate-200 dark:text-zinc-800">{s.num}</span>
              </div>
              <h3 className="font-semibold text-base text-slate-900 dark:text-white">{s.title}</h3>
              <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">{s.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-20 bg-white dark:bg-zinc-950/70 border-y border-slate-200/80 dark:border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">Platform Features</p>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-slate-900 dark:text-white">
              Engineered for Real Events & Academic Rigor
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((f) => (
              <div key={f.title} className="card-surface p-6 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center">
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* DMML SPOTLIGHT */}
      <section id="dmml" className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
        <div className="card-surface p-8 sm:p-12 grid lg:grid-cols-2 gap-10 items-center bg-gradient-to-br from-slate-900 to-indigo-950 text-white border-zinc-800">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-indigo-300">Data Mining & Machine Learning</p>
            <h2 className="text-3xl font-display font-bold">Real Algorithms. Zero Hardcoded Scores.</h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              While pretrained deep-learning networks extract normalized facial embeddings, EventLens
              executes authentic DMML algorithms on every search and analytics query:
            </p>
            <ul className="space-y-2 text-sm text-slate-200 pt-1">
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> <strong>KNN Search:</strong> Configurable K nearest neighbors with cosine distance.</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> <strong>Cosine Similarity:</strong> Exact angular scoring `(A · B) / (||A|| × ||B||)`.</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> <strong>K-Means Clustering:</strong> PCA 2D visualization, elbow curve & silhouette score.</li>
              <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> <strong>Model Evaluation:</strong> Precision, Recall, F1, Confusion Matrix, FMR & FNMR.</li>
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Detection', value: 'YuNet', sub: '5-landmark alignment' },
              { label: 'Embeddings', value: 'SFace', sub: '128-D L2-normalized' },
              { label: 'Retrieval', value: 'KNN', sub: 'Cosine distance metric' },
              { label: 'Clustering', value: 'K-Means', sub: 'PCA + Silhouette' },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl bg-white/5 border border-white/10 p-5">
                <p className="text-xs text-indigo-300">{card.label}</p>
                <p className="text-2xl font-display font-bold mt-1">{card.value}</p>
                <p className="text-xs text-slate-400 mt-1">{card.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
