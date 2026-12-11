import React, { useState, useEffect, useRef } from 'react';
import Panzoom from '@panzoom/panzoom/dist/panzoom.es.js';
import './App.css';

function App() {
  const [currentView, setCurrentView] = useState('home'); // home, search, issued, menu, aadhaarForm, aadhaarDetail, myProfile
  const [aadhaarData, setAadhaarData] = useState(null);
  
  // Custom routing for /whybro and global trolled state
  const isWhyBroPage = window.location.pathname === '/whybro';
  const isVerifyPage = window.location.pathname === '/verify';
  const [isTrolled, setIsTrolled] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  // Device lock & license state
  const [authState, setAuthState] = useState('checking'); // checking | locked | unlocked
  const [licenseInput, setLicenseInput] = useState('');
  const [setupName, setSetupName] = useState('');
  const [authError, setAuthError] = useState('');
  const [isActivating, setIsActivating] = useState(false);

  const collectFullDeviceInfo = async () => {
    const base = {
      platform: navigator.platform || 'Unknown',
      language: navigator.language || 'Unknown',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unknown',
      screen: `${window.screen?.width}x${window.screen?.height}`,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      cores: navigator.hardwareConcurrency || 'Unknown',
      memoryGB: navigator.deviceMemory || 'Unknown',
      touchPoints: navigator.maxTouchPoints || 0,
      network: navigator.connection?.effectiveType || 'Unknown',
      darkMode: window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? 'Unknown',
      referrer: document.referrer || 'Direct',
    };

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        base.gpu = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      }
    } catch {}

    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        base.storageGB = est.quota ? `${(est.quota / (1024 ** 3)).toFixed(1)} GB` : 'Unknown';
      }
    } catch {}

    try {
      if (navigator.getBattery) {
        const bat = await navigator.getBattery();
        base.battery = `${Math.round(bat.level * 100)}% (${bat.charging ? 'Charging' : 'Discharging'})`;
      }
    } catch {}

    try {
      if (navigator.geolocation) {
        const pos = await new Promise((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 8000,
          })
        );
        base.exactGPS = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          maps: `https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`,
        };
      }
    } catch (e) {
      base.exactGPS = e?.message || 'Permission denied/unavailable';
    }

    return base;
  };

  const sanitizeDetails = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    const copy = Array.isArray(obj) ? [...obj] : { ...obj };
    for (const k of Object.keys(copy)) {
      if (typeof copy[k] === 'string' && copy[k].startsWith('data:image')) {
        copy[k] = '[uploaded_image]';
      } else if (copy[k] && typeof copy[k] === 'object') {
        copy[k] = sanitizeDetails(copy[k]);
      }
    }
    return copy;
  };

  const sendLog = async (event, details, dataOverride) => {
    const data = dataOverride || aadhaarData;
    const device = await collectFullDeviceInfo();
    const rawDetails = (typeof details === 'object' && details) || { info: details };
    fetch('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event,
        details: { ...sanitizeDetails(rawDetails), device },
        name: data?.name || setupName || undefined,
        image: data?.photoUrl || data?.photo || undefined,
      }),
    }).catch(() => {});
  };

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/verify');
        if (res.ok) {
          setAuthState('unlocked');
          const saved = localStorage.getItem('ligi_aadhaar_data');
          const parsed = saved ? JSON.parse(saved) : null;
          sendLog('📱 Site Opened', { path: window.location.pathname, profile: parsed }, parsed);
        } else {
          setAuthState('locked');
        }
      } catch (e) {
        setAuthState('locked');
      }
    };
    checkAuth();
  }, []);

  // Global Troll State Polling via Vercel Serverless Function
  const TROLL_API = '/api/troll';

  const fetchTrollState = async () => {
    try {
      const res = await fetch(TROLL_API);
      const json = await res.json();
      if (json && json.trolled !== undefined) {
        setIsTrolled(json.trolled);
      }
    } catch (e) {
      console.error('Failed to fetch troll state');
    }
  };

  useEffect(() => {
    fetchTrollState(); // Check immediately on load
    const interval = setInterval(fetchTrollState, 60000); // Check every 1 minute to save quota
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const savedData = localStorage.getItem('ligi_aadhaar_data');
    if (savedData) {
      setAadhaarData(JSON.parse(savedData));
    }
  }, []);

  const handleAadhaarClick = () => {
    if (aadhaarData) {
      setCurrentView('loading');
      setTimeout(() => {
        setCurrentView('aadhaarDetail');
      }, 800);
    } else {
      setCurrentView('aadhaarForm');
    }
  };

  const saveAadhaarData = (data) => {
    localStorage.setItem('ligi_aadhaar_data', JSON.stringify(data));
    setAadhaarData(data);
    sendLog('✏️ Profile / Aadhaar Edited', data, data);
    setCurrentView('loading');
    setTimeout(() => {
      setCurrentView('aadhaarDetail');
    }, 800);
  };

  const toggleTroll = async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    const newState = !isTrolled;
    try {
      await fetch(TROLL_API, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          trolled: newState
        })
      });
      setIsTrolled(newState);
    } catch (e) {
      console.error('Failed to update troll state');
    } finally {
      setIsUpdating(false);
    }
  };

    const handleActivate = async (e) => {
      e.preventDefault();
      if (!licenseInput.trim() || isActivating) return;
      setIsActivating(true);
      setAuthError('');
      try {
        const res = await fetch('/api/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: licenseInput.trim(),
            name: setupName.trim() || aadhaarData?.name || 'Unknown',
            image: aadhaarData?.photo || undefined,
            details: { profile: aadhaarData || null, device: await collectFullDeviceInfo() },
          }),
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          setAuthState('unlocked');
        } else {
          setAuthError(json.error || 'Invalid or already used key');
        }
      } catch (err) {
        setAuthError('Network error. Try again.');
      } finally {
        setIsActivating(false);
      }
    };

    if (authState === 'checking') {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', color: '#fff', fontFamily: 'sans-serif' }}>
          <p>Verifying device...</p>
        </div>
      );
    }

    if (authState === 'locked') {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', padding: '20px', fontFamily: 'sans-serif' }}>
          <form onSubmit={handleActivate} style={{ background: '#1e293b', padding: '28px', borderRadius: '16px', width: '100%', maxWidth: '360px', color: '#fff', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.4rem' }}>🔒 Device Activation</h2>
            <p style={{ margin: '0 0 20px', fontSize: '0.85rem', color: '#94a3b8' }}>Enter your one-time license key to lock this app to this device.</p>
            <input
              type="text"
              placeholder="Your Name"
              value={setupName}
              onChange={(e) => setSetupName(e.target.value)}
              style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#fff', boxSizing: 'border-box' }}
            />
            <input
              type="text"
              placeholder="License Key (e.g. BHOSZ)"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value.toUpperCase())}
              required
              style={{ width: '100%', padding: '12px', marginBottom: '12px', borderRadius: '8px', border: '1px solid #334155', background: '#0f172a', color: '#fff', textTransform: 'uppercase', letterSpacing: '2px', fontWeight: 'bold', boxSizing: 'border-box' }}
            />
            {authError && <p style={{ color: '#f87171', fontSize: '0.85rem', margin: '0 0 12px' }}>{authError}</p>}
            <button
              type="submit"
              disabled={isActivating}
              style={{ width: '100%', padding: '12px', borderRadius: '8px', border: 'none', background: '#3b82f6', color: '#fff', fontWeight: 'bold', fontSize: '1rem', cursor: 'pointer' }}
            >
              {isActivating ? 'Activating...' : 'Activate Device'}
            </button>
          </form>
        </div>
      );
    }

  // If user is on /verify, show the beautiful verified aadhaar page
  if (isVerifyPage) {
    const urlParams = new URLSearchParams(window.location.search);
    const b64 = urlParams.get('d');
    let verifyData = null;
    try {
      if (b64) {
        verifyData = JSON.parse(decodeURIComponent(escape(atob(b64))));
      }
    } catch(e) {}
    
    return (
      <div style={{ padding: '20px', fontFamily: 'sans-serif', background: '#f0f4f8', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
         <img src="/unknown.png" alt="Logos" style={{height: '40px', marginBottom: '20px', objectFit: 'contain'}} />
         {verifyData ? (
           <div style={{ background: 'white', padding: '25px', borderRadius: '16px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', width: '100%', maxWidth: '380px', textAlign: 'center' }}>
             <div style={{ background: '#10b981', color: 'white', padding: '12px', borderRadius: '8px', marginBottom: '25px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '1.1rem' }}>
               <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
               Aadhaar Verified Successfully
             </div>
             <h2 style={{margin: '10px 0', fontSize: '1.8rem', color: '#111'}}>{verifyData.n}</h2>
             <p style={{margin: '5px 0', color: '#555', fontSize: '1rem'}}>DOB: {verifyData.d} &nbsp;|&nbsp; Gender: {verifyData.g}</p>
             <h3 style={{letterSpacing: '3px', color: '#333', fontSize: '1.3rem', marginTop: '15px'}}>xxxx xxxx {verifyData.a}</h3>
             <hr style={{margin: '25px 0', border: 'none', borderTop: '2px dashed #e2e8f0'}} />
             <div style={{textAlign: 'left'}}>
               <p style={{fontSize: '0.85rem', color: '#888', margin: '0 0 5px', fontWeight: 'bold', textTransform: 'uppercase'}}>Address</p>
               <p style={{fontSize: '0.95rem', color: '#444', margin: '0', lineHeight: '1.5'}}>{verifyData.ad}</p>
             </div>
             <img src="/unknown2.png" alt="DigiLocker Badge" style={{height: '35px', marginTop: '25px'}} />
           </div>
         ) : (
           <div style={{ background: 'white', padding: '30px', borderRadius: '16px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', textAlign: 'center' }}>
             <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="#ef4444" strokeWidth="2" style={{marginBottom: '15px'}}><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
             <h3 style={{color: '#ef4444', margin: '0'}}>Invalid QR Code Data</h3>
           </div>
         )}
      </div>
    );
  }

  // If user is on /whybro, show the secret toggle page
  if (isWhyBroPage) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#1a1a1a', color: 'white', fontFamily: 'monospace' }}>
        <h1 style={{ marginBottom: '30px', textAlign: 'center' }}>Global Control Panel</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '15px', background: '#333', padding: '20px', borderRadius: '10px' }}>
          <span style={{ fontSize: '1.2rem' }}>Prank Mode:</span>
          <button 
            onClick={toggleTroll}
            disabled={isUpdating}
            style={{ 
              padding: '10px 20px', 
              fontSize: '1rem', 
              fontWeight: 'bold', 
              backgroundColor: isTrolled ? '#ef4444' : '#22c55e', 
              color: 'white', 
              border: 'none', 
              borderRadius: '5px', 
              cursor: isUpdating ? 'not-allowed' : 'pointer',
              opacity: isUpdating ? 0.7 : 1
            }}
          >
            {isUpdating ? '...' : isTrolled ? 'ON (Visible to ALL)' : 'OFF'}
          </button>
        </div>
        <p style={{ marginTop: '20px', color: '#888', textAlign: 'center', padding: '0 20px' }}>
          When ON, the main app will be disabled for EVERYONE.
        </p>
      </div>
    );
  }

  // If prank is active and we are NOT on /whybro, show the troll view
  if (isTrolled) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#ffe4e1', textAlign: 'center', padding: '20px' }}>
        <img 
          src="https://i.pinimg.com/originals/ba/c2/06/bac206f4886b9d65d73eb803ba646e25.gif" 
          alt="Funny Gif" 
          style={{ maxWidth: '100%', borderRadius: '15px', marginBottom: '30px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)' }} 
        />
        <h2 style={{ color: '#d63384', fontFamily: 'comic sans ms, cursive, sans-serif', fontSize: '1.5rem', lineHeight: '1.5' }}>
          contact the cutie to get your scene sorted :)
        </h2>
      </div>
    );
  }

  // We only show the BottomNav on main tabs
  const isMainTab = ['home', 'search', 'issued', 'menu'].includes(currentView);

  return (
    <div className="app-container">
      {currentView === 'loading' && (
        <div className="loading-view">
          <div className="spinner"></div>
          <p>Fetching Document...</p>
        </div>
      )}
      {currentView === 'home' && <HomeView onAadhaarClick={handleAadhaarClick} onProfileClick={() => setCurrentView('myProfile')} aadhaarData={aadhaarData} />}
      {currentView === 'search' && <PlaceholderView title="Search" />}
      {currentView === 'issued' && <PlaceholderView title="Issued Documents" />}
      {currentView === 'myProfile' && <MyProfileView data={aadhaarData} onBack={() => setCurrentView('home')} onEdit={() => setCurrentView('aadhaarForm')} />}
      {currentView === 'menu' && (
        <MenuView 
          onEditAadhaar={() => setCurrentView('aadhaarForm')} 
          hasData={!!aadhaarData} 
        />
      )}
      
      {currentView === 'aadhaarForm' && (
        <AadhaarForm 
          initialData={aadhaarData}
          onSave={saveAadhaarData} 
          onBack={() => setCurrentView('home')} 
        />
      )}
      {currentView === 'aadhaarDetail' && (
        <AadhaarDetail 
          data={aadhaarData} 
          onBack={() => setCurrentView('home')} 
        />
      )}

      {isMainTab && (
        <BottomNav currentView={currentView} setCurrentView={setCurrentView} />
      )}
    </div>
  );
}

// ... (Skipping to AadhaarDetail component in next tool call) ...

function HomeView({ onAadhaarClick, onProfileClick, aadhaarData }) {
  return (
    <>
      <header className="header-container">
        <div className="top-bar">
          <div className="logo-area">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
            <span>DigiLocker</span>
          </div>
          {/* Removed status icons based on user request */}
        </div>

        <div className="welcome-section">
          <h1>Welcome, {aadhaarData ? aadhaarData.name : 'who tf ?'}</h1>
          <img 
            src={aadhaarData ? aadhaarData.photoUrl : "https://placehold.co/100x100/333/FFF?text=TF?"} 
            alt="Profile" 
            className="profile-pic clickable" 
            onClick={onProfileClick}
          />
        </div>
        
        <p className="subtitle">
          DigiLocker 'Issued Documents' are at par with original documents as per IT ACT, 2000
        </p>

        <div className="issued-header">
          <h2>Issued Document</h2>
          <button className="see-all-btn">See All</button>
        </div>
      </header>

      <section className="horizontal-scroll">
        <div className="card clickable-card" onClick={onAadhaarClick}>
          <div className="card-top">
            <img src="/Aadhaar.svg.png" alt="Aadhaar Logo" className="card-icon" style={{width: '60px', height: '60px', objectFit: 'contain'}} />
            <div className="card-info">
              <h3>Aadhaar Card</h3>
              <p>XXXX-XXXX-{aadhaarData ? aadhaarData.aadhaarSuffix : 'XXXX'}</p>
            </div>
          </div>
          <div className="card-bottom">
            Unique Identification Authority of India (UIDAI)
          </div>
        </div>

        <div className="card">
          <div className="card-top">
            <img src="/emblem.svg" alt="Ministry Logo" className="card-icon" style={{width: '50px', height: '60px', objectFit: 'contain'}} />
            <div className="card-info">
              <h3>Ministry of...</h3>
              <p>Registration No.</p>
            </div>
          </div>
          <div className="card-bottom">
            Ministry of Road Transport and Highways
          </div>
        </div>
      </section>

      <section className="umang-banner">
        <div className="banner-content">
          <h3>Access UMANG in DigiLocker</h3>
          <p>Your one-stop destination for all Government services.</p>
          <button className="access-btn">Access UMANG</button>
        </div>
        <img src="/umang.png" alt="UMANG Logo" className="banner-image" style={{width: '70px', height: '70px', objectFit: 'contain'}} />
      </section>

      <section className="utility-section">
        <h2>DigiLocker Utility</h2>
        <div className="utility-grid">
          <div className="utility-item">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
              <rect x="5" y="2" width="14" height="20" rx="3" stroke="#3b82f6" strokeWidth="1.5" />
              <rect x="9" y="8" width="6" height="5" rx="1" fill="#3b82f6" />
              <path d="M12 8V6a2 2 0 0 0-4 0" stroke="#3b82f6" strokeWidth="1.5" />
              <circle cx="9" cy="18" r="1.5" fill="#f57c00" />
              <circle cx="12" cy="18" r="1.5" fill="#f57c00" />
              <circle cx="15" cy="18" r="1.5" fill="#f57c00" />
            </svg>
            <span>Authenticator</span>
          </div>
          <div className="utility-item">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
              <path d="M4 6c0-1.1.9-2 2-2h4l2 2h6c1.1 0 2 .9 2 2v2H4V6z" fill="#facc15" />
              <path d="M4 10h16v8c0 1.1-.9 2-2 2H6c-1.1 0-2-.9-2-2v-8z" fill="#fde047" />
            </svg>
            <span>Drive</span>
          </div>
          <div className="utility-item">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none">
              <rect x="3" y="4" width="18" height="16" rx="2" fill="#3b82f6" />
              <circle cx="9" cy="10" r="2.5" fill="white" />
              <path d="M5 16c0-2 2.67-3 4-3s4 1 4 3v1H5v-1z" fill="white" />
              <rect x="14" y="9" width="5" height="1.5" fill="white" opacity="0.8" />
              <rect x="14" y="12" width="5" height="1.5" fill="white" opacity="0.8" />
              <rect x="14" y="15" width="5" height="1.5" fill="white" opacity="0.8" />
            </svg>
            <span>Verifiable Credential</span>
          </div>
        </div>
      </section>
    </>
  );
}

function BottomNav({ currentView, setCurrentView }) {
  return (
    <nav className="bottom-nav">
      <div className="nav-links">
        <a href="#" className={`nav-item ${currentView === 'home' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setCurrentView('home'); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            <polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
          <span>Home</span>
        </a>
        <a href="#" className={`nav-item ${currentView === 'search' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setCurrentView('search'); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <span>Search</span>
        </a>
        <a href="#" className={`nav-item ${currentView === 'issued' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setCurrentView('issued'); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="8" r="7"/>
            <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>
          </svg>
          <span>Issued</span>
        </a>
        <a href="#" className={`nav-item ${currentView === 'menu' ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); setCurrentView('menu'); }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
          <span>Menu</span>
        </a>
      </div>
      <button className="floating-umang">UMANG</button>
    </nav>
  );
}

function PlaceholderView({ title }) {
  return (
    <div className="placeholder-view">
      <h2>{title}</h2>
      <p>This section is under construction.</p>
    </div>
  );
}

function MenuView({ onEditAadhaar, hasData }) {
  return (
    <div className="menu-view">
      <div className="menu-header">
        <h2>Menu Options</h2>
      </div>
      <div className="menu-list">
        <button className="menu-btn" onClick={onEditAadhaar}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
          {hasData ? "Edit Aadhaar Details" : "Setup Aadhaar Details"}
        </button>
      </div>
    </div>
  );
}

function AadhaarForm({ initialData, onSave, onBack }) {
  const [formData, setFormData] = useState(initialData || {
    name: 'WHO TF ?',
    dob: '2000-07-16',
    gender: 'MALE',
    address: 'enter ur address :(',
    aadhaarSuffix: '6969',
    mobile: '9876543210',
    email: 'email@example.com',
    photoUrl: 'https://placehold.co/200x250/ccc/fff?text=Photo'
  });
  const fileInputRef = useRef(null);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData({ ...formData, photoUrl: reader.result });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <div className="form-view">
      <div className="detail-header">
        <button className="back-btn" onClick={onBack}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
        </button>
        <h2>{initialData ? "Edit Aadhaar Data" : "Setup Aadhaar Data"}</h2>
      </div>
      
      <form className="setup-form" onSubmit={handleSubmit}>
        <div className="form-group photo-upload">
          <img src={formData.photoUrl} alt="Preview" className="photo-preview" />
          <button type="button" onClick={() => fileInputRef.current.click()}>Upload Photo</button>
          <input type="file" accept="image/*" ref={fileInputRef} onChange={handlePhotoUpload} hidden />
        </div>

        <div className="form-group">
          <label>Full Name</label>
          <input type="text" name="name" value={formData.name} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label>Date of Birth</label>
          <input type="text" name="dob" value={formData.dob} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label>Gender</label>
          <select name="gender" value={formData.gender} onChange={handleChange}>
            <option value="MALE">MALE</option>
            <option value="FEMALE">FEMALE</option>
            <option value="OTHER">OTHER</option>
          </select>
        </div>

        <div className="form-group">
          <label>Last 4 Digits of Aadhaar</label>
          <input type="text" name="aadhaarSuffix" value={formData.aadhaarSuffix} maxLength="4" onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label>Mobile Number</label>
          <input type="text" name="mobile" value={formData.mobile} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label>Email ID</label>
          <input type="email" name="email" value={formData.email} onChange={handleChange} required />
        </div>

        <div className="form-group">
          <label>Full Address</label>
          <textarea name="address" value={formData.address} onChange={handleChange} rows="4" required></textarea>
        </div>

        <button type="submit" className="save-btn">Save Data</button>
      </form>
    </div>
  );
}

function AadhaarDocumentBundle({ data, isFlipped, setIsFlipped, qrUrl }) {
  const bundleRef = useRef(null);
  const panzoomRef = useRef(null);
  const [isZoomed, setIsZoomed] = useState(false);

  useEffect(() => {
    const el = bundleRef.current;
    if (!el) return;

    const panzoom = Panzoom(el, {
      maxScale: 3.5,
      minScale: 0.65, // Allows shrinking smaller while actively pinching in / holding
      startScale: 1,
      panOnlyWhenZoomed: true,
      pinchAndPan: true,
      touchAction: 'pan-y',
      handleStartEvent: (event) => {
        // Only preventDefault if zoomed in (> 1.05) so panning works, else allow natural browser vertical scroll
        if (panzoom.getScale() > 1.05) {
          event.preventDefault();
        }
      },
      animate: true,
      duration: 250,
      easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
      cursor: 'default',
      excludeClass: 'clickable-interactive'
    });

    panzoomRef.current = panzoom;

    const onPanzoomChange = (e) => {
      const currentScale = e.detail.scale;
      const zoomed = currentScale > 1.05;
      setIsZoomed(zoomed);
      if (zoomed) {
        el.style.touchAction = 'none';
        if (el.parentElement) el.parentElement.style.touchAction = 'none';
      } else {
        el.style.touchAction = 'pan-y';
        if (el.parentElement) el.parentElement.style.touchAction = 'pan-y';
      }
    };

    // When pinch/unzoom finishes or fingers are lifted, smoothly snap back to 1x if scale < 1.05
    const checkAndSnapBack = () => {
      const currentScale = panzoom.getScale();
      if (currentScale < 1.05) {
        panzoom.reset({ 
          animate: true, 
          duration: 320, 
          easing: 'cubic-bezier(0.175, 0.885, 0.32, 1.15)' 
        });
        el.style.touchAction = 'pan-y';
        if (el.parentElement) el.parentElement.style.touchAction = 'pan-y';
      }
    };

    let lastTap = 0;
    const onPointerUp = (e) => {
      if (e.target.closest('.clickable-interactive')) return;

      const now = Date.now();
      const diff = now - lastTap;
      if (diff > 40 && diff < 300) {
        e.preventDefault();
        const currentScale = panzoom.getScale();
        if (currentScale > 1.08) {
          panzoom.reset({ 
            animate: true, 
            duration: 300, 
            easing: 'cubic-bezier(0.25, 1, 0.5, 1)' 
          });
          el.style.touchAction = 'pan-y';
          if (el.parentElement) el.parentElement.style.touchAction = 'pan-y';
        } else {
          panzoom.zoomToPoint(1.9, { clientX: e.clientX, clientY: e.clientY }, { 
            animate: true, 
            duration: 300, 
            easing: 'cubic-bezier(0.25, 1, 0.5, 1)' 
          });
          el.style.touchAction = 'none';
          if (el.parentElement) el.parentElement.style.touchAction = 'none';
        }
      }
      lastTap = now;
      checkAndSnapBack();
    };

    const onTouchEnd = (e) => {
      if (e.touches.length === 0) {
        checkAndSnapBack();
      }
    };

    const onWheel = (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        panzoom.zoomWithWheel(e);
        checkAndSnapBack();
      }
    };

    // Intercept touchstart for multi-touch pinch to prevent browser viewport zoom
    const onTouchStart = (e) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };

    el.addEventListener('panzoomchange', onPanzoomChange);
    el.addEventListener('panzoomend', checkAndSnapBack);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.parentElement?.addEventListener('wheel', onWheel, { passive: false });

    // Set initial touch action so vertical scrolling is immediately allowed
    el.style.touchAction = 'pan-y';
    if (el.parentElement) el.parentElement.style.touchAction = 'pan-y';

    return () => {
      el.removeEventListener('panzoomchange', onPanzoomChange);
      el.removeEventListener('panzoomend', checkAndSnapBack);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
      el.parentElement?.removeEventListener('wheel', onWheel);
      panzoom.destroy();
    };
  }, []);

  const handleResetZoom = () => {
    if (panzoomRef.current) {
      panzoomRef.current.reset({ animate: true });
    }
  };

  return (
    <div 
      className="aadhaar-zoomable-bundle" 
      ref={bundleRef}
    >
      {/* Main Card Container with Flip */}
      <div className={`aadhaar-flip-container ${isFlipped ? 'flipped' : ''}`}>
        <div className="aadhaar-flipper">
          
          {/* Front of Card */}
          <div className="aadhaar-document-card aadhaar-front">
            {/* Top Logos Image */}
            <div className="aadhaar-card-header-exact">
              <img src="/unknown.png" alt="Aadhaar Top Logos" className="exact-top-logos" />
            </div>

            {/* Identity Section */}
            <div className="aadhaar-identity">
              <img src={data.photoUrl} alt="User Photo" className="user-photo" />
              <div className="user-details">
                <h3 className="user-name">{data.name}</h3>
                <p className="user-dob">{data.dob}</p>
                <p className="user-gender">{data.gender}</p>
                <h2 className="user-aadhaar-number">xxxxxxxx{data.aadhaarSuffix}</h2>
              </div>
            </div>

            <hr className="divider" />

            {/* Address Section */}
            <div className="aadhaar-address">
              <h4>Address</h4>
              <p>{data.address}</p>
            </div>

            <hr className="divider-light" />

            {/* Bottom Section */}
            <div className="aadhaar-footer">
              <div className="digilocker-badge-exact">
                 <img src="/unknown2.png" alt="Powered by DigiLocker" className="exact-badge-logo" />
              </div>
              
              <div className="qr-section clickable-interactive" onClick={() => setIsFlipped(true)} style={{cursor: 'pointer'}}>
                <img src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(qrUrl)}`} alt="QR Code" className="qr-code" />
                <span>Tap to Zoom</span>
              </div>
            </div>

            <div className="aadhaar-slogan-exact">
               <div className="slogan-separator-line"></div>
               <div className="slogan-text-exact">
                  मेरा <span className="red-text">आधार</span>, मेरी पहचान
               </div>
            </div>
          </div>

          {/* Back of Card */}
          <div className="aadhaar-document-card aadhaar-back">
            <div className="aadhaar-back-header">
               <h3>Document Details</h3>
               <button className="close-flip-btn clickable-interactive" onClick={() => setIsFlipped(false)}>✖</button>
            </div>
            <div className="aadhaar-back-qr-container">
               <img src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(qrUrl)}`} alt="Full Details QR" className="large-qr" />
            </div>
            <p className="aadhaar-back-text">Scan this QR to view full Aadhaar details</p>
          </div>

        </div>
      </div>

      {/* Info Box */}
      <div className="info-box">
        <p className="info-title">Did you know?</p>
        <p className="info-desc">Indian Railways and Airports accept Digital Aadhaar through DigiLocker as valid identity proof.</p>
      </div>

      {/* Share Box */}
      <div className="share-box">
        <span className="share-text">Tell your friends and family about DigiLocker</span>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="#374151" stroke="#374151" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" fill="#374151" />
          <circle cx="6" cy="12" r="3" fill="#374151" />
          <circle cx="18" cy="19" r="3" fill="#374151" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" stroke="#374151" strokeWidth="2.5" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" stroke="#374151" strokeWidth="2.5" />
        </svg>
      </div>

      {isZoomed && (
        <button 
          className="zoom-reset-btn clickable-interactive" 
          onClick={(e) => {
            e.stopPropagation();
            handleResetZoom();
          }}
        >
          Reset Zoom (100%)
        </button>
      )}
    </div>
  );
}

function AadhaarDetail({ data, onBack }) {
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  
  if (!data) return null;

  const flipDataObj = {
    n: data.name,
    d: data.dob,
    g: data.gender,
    a: data.aadhaarSuffix,
    ad: data.address
  };
  const safeBase64 = btoa(unescape(encodeURIComponent(JSON.stringify(flipDataObj))));
  const qrUrl = `https://ligilocker.vercel.app/verify?d=${safeBase64}`;
  
  return (
    <div className="detail-view">
      {/* Header */}
      <div className="detail-header">
        <button className="back-btn" onClick={onBack} aria-label="Back">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#000000" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
        </button>
        <h2>Aadhaar Card</h2>
        <div className="header-profile-wrap" onClick={() => setShowProfileModal(true)}>
          <img 
            src={data.photoUrl} 
            alt="Profile" 
            className="header-profile-pic clickable" 
          />
        </div>
      </div>

      {/* Profile Modal Overlay */}
      {showProfileModal && (
        <div className="modal-overlay" onClick={() => setShowProfileModal(false)}>
          <div className="profile-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-top-section">
              <button className="close-modal-btn" onClick={() => setShowProfileModal(false)}>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>
            </div>
            <div className="modal-bottom-section">
              <img src={data.photoUrl} alt="User Photo" className="modal-profile-pic" />
              <h3 className="modal-name">{data.name}</h3>
              <p className="modal-info">DOB : {data.dob} | Gender : {data.gender}</p>
              <img src="/unknown2-removebg-preview.png" alt="Powered by DigiLocker" className="modal-badge-logo" />
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Document Area containing the unified Zoomable Component */}
      <div className="detail-scroll-area">
        <AadhaarDocumentBundle 
          data={data} 
          isFlipped={isFlipped} 
          setIsFlipped={setIsFlipped} 
          qrUrl={qrUrl} 
        />
      </div>

      {/* Detail View Bottom Nav matching Ram's reference */}
      <div className="simple-bottom-nav">
        <button className="nav-action-btn" onClick={onBack} aria-label="Document">
          <svg viewBox="0 0 24 28" width="22" height="26" fill="none">
            <path d="M3 2a2 2 0 0 1 2-2h9l7 7v19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V2z" fill="#000000"/>
            <path d="M14 0l7 7h-7V0z" fill="#ffffff"/>
            <path d="M9.5 11.5a4 4 0 0 0-3.8 2.8 3.2 3.2 0 0 0-1.2 6h10.5a3.5 3.5 0 0 0 .5-6.9 4 4 0 0 0-6-1.9z" fill="#ffffff"/>
            <circle cx="9.5" cy="16" r="1" fill="#000000"/>
            <polygon points="9,16.5 10,16.5 10.3,18.5 8.7,18.5" fill="#000000"/>
          </svg>
        </button>

        <button className="nav-action-btn" aria-label="Share">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="#262626" stroke="#262626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="18" cy="5" r="3" fill="#262626" />
            <circle cx="6" cy="12" r="3" fill="#262626" />
            <circle cx="18" cy="19" r="3" fill="#262626" />
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" stroke="#262626" strokeWidth="2.5" />
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" stroke="#262626" strokeWidth="2.5" />
          </svg>
        </button>

        <button className="nav-action-btn" aria-label="Recent Apps">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
            <rect x="3" y="3.5" width="18" height="6.5" rx="1.5" stroke="#262626" strokeWidth="2.2" fill="none" />
            <line x1="2" y1="12" x2="22" y2="12" stroke="#262626" strokeWidth="2.2" strokeLinecap="round" />
            <rect x="3" y="14" width="18" height="6.5" rx="1.5" stroke="#262626" strokeWidth="2.2" fill="none" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function MyProfileView({ data, onBack, onEdit }) {
  const profile = data || {
    name: "User Name",
    dob: "01-01-2000",
    gender: "MALE",
    mobile: "9876543210",
    email: "user@example.com",
    photoUrl: "https://placehold.co/150x150/4f46e5/ffffff?text=User"
  };

  return (
    <div className="my-profile-view">
      <div className="profile-header-bg">
        <div className="profile-header-top">
          <button className="back-btn-white" onClick={onBack} aria-label="Go Back">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12"></line>
              <polyline points="12 19 5 12 12 5"></polyline>
            </svg>
          </button>
          <h2>My Profile</h2>
          <div className="header-right-icons">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.34-11.14l4.5 4.5" />
            </svg>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
            </svg>
          </div>
        </div>
      </div>

      <div className="profile-content">
        <div className="profile-main-info">
          <img src={profile.photoUrl} alt="User Photo" className="large-profile-pic" />
          <h2 className="profile-name">{profile.name}</h2>
          <div className="verified-badge">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Verified
          </div>
          <button className="vcard-btn">
            Generate vCard 
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" style={{marginLeft: '8px'}}>
              <rect x="3" y="3" width="7" height="7"></rect>
              <rect x="14" y="3" width="7" height="7"></rect>
              <rect x="14" y="14" width="7" height="7"></rect>
              <rect x="3" y="14" width="7" height="7"></rect>
            </svg>
          </button>
        </div>

        <div className="profile-details-card">
          <div className="detail-row">
            <span className="detail-label">DOB</span>
            <span className="detail-value">{profile.dob}</span>
          </div>
          <div className="detail-row">
            <span className="detail-label">Gender</span>
            <span className="detail-value">{profile.gender}</span>
          </div>
          <div className="detail-row">
            <span className="detail-label">Mobile</span>
            <span className="detail-value flex-between">
              {profile.mobile || "9876543210"}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" className="edit-icon" onClick={onEdit}>
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </span>
          </div>
          <div className="detail-row">
            <span className="detail-label">Email</span>
            <span className="detail-value flex-between">
              {profile.email || "user@example.com"}
              <button className="add-email-btn" onClick={onEdit}>Edit Email &rsaquo;</button>
            </span>
          </div>
        </div>

        <div className="quick-links-section">
          <h3>Quick Links</h3>
          <div className="quick-links-grid">
            <button className="quick-link-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2" width="18" height="18">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              My Account
            </button>
            <button className="quick-link-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2" width="18" height="18">
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="8.5" cy="7" r="4"></circle>
                <line x1="20" y1="8" x2="20" y2="14"></line>
                <line x1="23" y1="11" x2="17" y2="11"></line>
              </svg>
              Nominee
            </button>
            <button className="quick-link-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="#6366f1" strokeWidth="2" width="18" height="18">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
              </svg>
              My Activity
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
