import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, Images, QrCode, Search } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { api, assetUrl } from '../services/api';
import { EventItem } from '../types';
import { QRScannerModal } from '../components/QRScannerModal';

export function ExploreEventsPage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    api
      .get<EventItem[]>('/events')
      .then((res) => setEvents(res.data))
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = events.filter(
    (e) =>
      e.name.toLowerCase().includes(query.toLowerCase()) ||
      (e.location || '').toLowerCase().includes(query.toLowerCase()) ||
      (e.category || '').toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#09090b]">
      <Navbar />

      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-3xl font-display font-bold text-slate-900 dark:text-white">Explore Events</h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              Select a published event or scan its unique QR code to find your photographs.
            </p>
          </div>
          <div className="flex items-center gap-2.5 w-full md:w-auto">
            <div className="relative flex-1 md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search events, location..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="input-field pl-10"
              />
            </div>
            <button onClick={() => setScannerOpen(true)} className="btn-primary text-sm shrink-0 py-2.5">
              <QrCode className="w-4 h-4" /> Scan QR
            </button>
          </div>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-surface h-72 animate-pulse bg-slate-200 dark:bg-zinc-900" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="card-surface p-12 text-center space-y-3">
            <QrCode className="w-10 h-10 mx-auto text-slate-400" />
            <h3 className="font-semibold text-lg">No published events yet</h3>
            <p className="text-sm text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
              Once an event organizer creates and publishes an event, it will appear here with its live face-search gallery.
            </p>
            <Link to="/admin/login" className="btn-primary text-sm inline-flex mt-2">
              Open Organizer Portal
            </Link>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((ev) => (
              <Link
                key={ev.id}
                to={ev.qr_token ? `/e/${ev.qr_token}` : '#'}
                className="card-surface overflow-hidden group hover:border-brand-500/50 transition-all flex flex-col"
              >
                <div className="h-44 bg-gradient-to-br from-brand-600/20 to-indigo-900/30 relative overflow-hidden">
                  {ev.cover_image_url ? (
                    <img
                      src={assetUrl(ev.cover_image_url)}
                      alt={ev.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-brand-500/50">
                      <Images className="w-12 h-12" />
                    </div>
                  )}
                  <span className="absolute top-3 left-3 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-black/60 backdrop-blur text-white">
                    {ev.category || 'Event'}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col gap-3">
                  <div>
                    <p className="text-[11px] font-mono text-brand-600 dark:text-brand-400">{ev.event_code}</p>
                    <h3 className="font-semibold text-lg text-slate-900 dark:text-white group-hover:text-brand-500 transition-colors">
                      {ev.name}
                    </h3>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-zinc-400 space-y-1">
                    {ev.location && (
                      <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {ev.location}</p>
                    )}
                    {ev.event_date && (
                      <p className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> {ev.event_date}</p>
                    )}
                  </div>

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-zinc-400">{ev.photo_count} photos · {ev.face_count} faces</span>
                    <span className="font-semibold text-brand-600 dark:text-brand-400">Find My Photos →</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Footer />
      {scannerOpen && <QRScannerModal onClose={() => setScannerOpen(false)} />}
    </div>
  );
}
