import React, { useState, useRef } from 'react';
import { parseCSV, generateAllConfigs } from './engine.js';
import './index.css';

const INITIAL_DATA = [
  { device: 'Router_A1', ip: '10.10.1.1', mask: '255.255.255.0', vlan: '10', iface: 'Gi0/0', description: '', gateway: '', type: '', vlanName: '', speed: '', duplex: '', nativeVlan: '', trunkAllowed: '', portMode: '', dhcp: '', isShutdown: false },
  { device: 'Switch_C2', ip: '10.20.1.5', mask: '255.255.255.0', vlan: '20', iface: 'Gi0/1', description: '', gateway: '', type: '', vlanName: '', speed: '', duplex: '', nativeVlan: '', trunkAllowed: '', portMode: '', dhcp: '', isShutdown: false },
  { device: 'Switch_C3', ip: '10.20.1.6', mask: '255.255.255.0', vlan: '20', iface: 'Gi0/2', description: '', gateway: '', type: '', vlanName: '', speed: '', duplex: '', nativeVlan: '', trunkAllowed: '', portMode: '', dhcp: '', isShutdown: false },
];

function App() {
  const [data, setData] = useState(INITIAL_DATA);
  const [result, setResult] = useState(() => generateAllConfigs(INITIAL_DATA));
  const [activeDevice, setActiveDevice] = useState(null); // null = show all
  const [fileName, setFileName] = useState('');
  const [copyLabel, setCopyLabel] = useState('COPY');
  const fileRef = useRef(null);

  const openFilePicker = () => fileRef.current?.click();

  const onFileSelected = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const parsed = parseCSV(ev.target.result);
      if (parsed.length > 0) {
        setData(parsed);
        const r = generateAllConfigs(parsed);
        setResult(r);
        setActiveDevice(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImport = () => {
    const r = generateAllConfigs(data);
    setResult(r);
  };

  const copyText = (text, label) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopyLabel('COPIED ✓');
      setTimeout(() => setCopyLabel('COPY'), 1500);
    });
  };

  const activeCLI = activeDevice
    ? result.devices[activeDevice]?.config || ''
    : result.full;

  const deviceNames = Object.keys(result.devices);

  return (
    <div className="layout-container">
      <input type="file" accept=".csv" ref={fileRef} style={{ display: 'none' }} onChange={onFileSelected} />

      {/* Top Navigation */}
      <nav className="top-nav">
        <div className="nav-brand">
          <div className="logo-bars"><span /><span /><span /><span /></div>
          <h2>Cisco Configurator</h2>
        </div>
        <div className="nav-links">
          <a href="#" className="active">Dashboard</a>
          <a href="#">Projects</a>
          <a href="#">Devices</a>
          <a href="#">Settings</a>
        </div>
        <div className="nav-profile">
          <div className="avatar">JD</div>
          <span>J. Doe</span>
        </div>
      </nav>

      <main className="dashboard-content">

        {/* Upload Panel */}
        <div className="panel upload-panel">
          <div className="panel-header">ADDRESSESKEMA UPLOAD</div>
          <div className="dropzone" onClick={openFilePicker}>
            <svg className="cloud-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
            </svg>
            <h4>Cloud Upload</h4>
            <p>CSV with any column layout</p>
          </div>
          <div className="file-queue">
            {fileName ? `FILE: ${fileName}` : 'NO FILE LOADED'}
          </div>
          <div className="upload-actions">
            <button className="btn outline" onClick={openFilePicker}>Browse</button>
            <button className="btn primary" onClick={handleImport}>Generate</button>
          </div>
        </div>

        {/* Data Table */}
        <div className="panel wide-table-panel">
          <div className="panel-header">DATA TABLE PREVIEW — {data.length} rows parsed</div>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>DEVICE</th>
                  <th>IP ADDRESS</th>
                  <th>SUBNET MASK</th>
                  <th>VLAN</th>
                  <th>INTERFACE</th>
                  <th>MODE</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row, i) => (
                  <tr key={i}>
                    <td>{row.device || '—'}</td>
                    <td className="mono">{row.ip || '—'}</td>
                    <td className="mono">{row.mask || '—'}</td>
                    <td>{row.vlan || '—'}</td>
                    <td className="mono">{row.iface || '—'}</td>
                    <td>{row.portMode || 'auto'}</td>
                    <td><span className="status-badge">{row.isShutdown ? 'Shut' : 'Ready'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Device Selector */}
        <div className="panel device-panel">
          <div className="panel-header">DEVICES ({deviceNames.length})</div>
          <div className="device-list">
            <button
              className={`device-btn ${activeDevice === null ? 'active' : ''}`}
              onClick={() => setActiveDevice(null)}
            >
              <div className="device-btn-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>
              </div>
              <div className="device-btn-label">
                <strong>All Devices</strong>
                <small>Global Configuration</small>
              </div>
            </button>
            {deviceNames.map(name => {
              const info = result.devices[name];
              const isRouter = info.type === 'router';
              const isL3 = info.type === 'l3switch';
              
              return (
                <button
                  key={name}
                  className={`device-btn ${activeDevice === name ? 'active' : ''}`}
                  onClick={() => setActiveDevice(name)}
                >
                  <div className="device-btn-icon">
                    {isRouter ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/></svg>
                    ) : isL3 ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M12 10v4M8 12h8"/></svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="8" width="20" height="8" rx="2"/><path d="M6 12h2M10 12h2M14 12h2M18 12h2"/></svg>
                    )}
                  </div>
                  <div className="device-btn-label">
                    <strong>{name}</strong>
                    <small>{info.type.toUpperCase()} • {info.rowCount} ports</small>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* CLI Output */}
        <div className="panel cli-panel">
          <div className="cli-header">
            <div className="panel-header">
              {activeDevice ? `CLI — ${activeDevice}` : 'CLI — ALL DEVICES'}
            </div>
            <button className="btn primary small" onClick={() => copyText(activeCLI)}>
              {copyLabel}
            </button>
          </div>
          <div className="code-editor">
            <pre><code>{activeCLI}</code></pre>
          </div>
        </div>

      </main>
    </div>
  );
}

export default App;
