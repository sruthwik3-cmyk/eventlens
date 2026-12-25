import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#09090b]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 space-y-3">
            <Logo />
            <p className="text-sm text-slate-600 dark:text-zinc-400 max-w-md leading-relaxed">
              Your Memories, Found in Seconds. EventLens combines deep-learning face detection,
              secure QR-based event access, and transparent DMML algorithms (KNN, Cosine Similarity,
              and K-Means) to help every attendee discover their moments instantly.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-sm mb-3 text-slate-900 dark:text-white">Platform</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-zinc-400">
              <li><Link to="/events" className="hover:text-brand-500">Explore Events</Link></li>
              <li><Link to="/login" className="hover:text-brand-500">Student Portal</Link></li>
              <li><Link to="/admin/login" className="hover:text-brand-500">Organizer Portal</Link></li>
              <li><a href="/#how-it-works" className="hover:text-brand-500">How QR Access Works</a></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-sm mb-3 text-slate-900 dark:text-white">Privacy & Trust</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-zinc-400">
              <li>Selfies processed in memory & deleted</li>
              <li>Explicit biometric consent required</li>
              <li>Private event passcode protection</li>
              <li>Contact: hello@eventlens.app</li>
            </ul>
          </div>
        </div>
        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-500">
          <span>© {new Date().getFullYear()} EventLens. Built for academic & commercial excellence.</span>
          <span>Powered by FastAPI · OpenCV YuNet/SFace · Scikit-learn · React</span>
        </div>
      </div>
    </footer>
  );
}
