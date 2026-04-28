import React, { useState } from 'react';
import './index.css';

const MOCK_DATA = [
  { device: 'R1', type: 'Router', interface: 'g0/0', ip: '192.168.1.1', mask: '255.255.255.0' },
  { device: 'R1', type: 'Router', interface: 'g0/1', ip: '10.0.0.1', mask: '255.255.255.252' },
  { device: 'SW1', type: 'Switch', interface: 'vlan1', ip: '192.168.1.2', mask: '255.255.255.0' },
];

const MOCK_CLI = `! R1 Configuration
enable
configure terminal
hostname R1
!
interface g0/0
 ip address 192.168.1.1 255.255.255.0
 no shutdown
!
interface g0/1
 ip address 10.0.0.1 255.255.255.252
 no shutdown
!
end
write memory
`;

function App() {
  const [data, setData] = useState(MOCK_DATA);
  const [cli, setCli] = useState(MOCK_CLI);

  return (
    <div className="layout-container">
      <header className="header">
        <h1>Cisco Auto-Configurator</h1>
        <p className="subtitle">Upload your Addresseskema and generate IOS configs instantly.</p>
      </header>

      <main className="main-content">
        {/* Left: Upload Area */}
        <div className="panel upload-panel">
          <h2>1. Upload Addresseskema</h2>
          <div className="dropzone">
            <p>Drag & Drop CSV/Excel here</p>
            <span className="or">- or -</span>
            <button className="btn-primary">Browse Files</button>
          </div>
          <div className="upload-help">
            <p>Supports .csv, .xlsx</p>
          </div>
        </div>

        {/* Middle: Data Table */}
        <div className="panel data-panel">
          <h2>2. Parsed Network Data</h2>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Device</th>
                  <th>Type</th>
                  <th>Interface</th>
                  <th>IP Address</th>
                  <th>Subnet Mask</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.device}</td>
                    <td>{row.type}</td>
                    <td>{row.interface}</td>
                    <td>{row.ip}</td>
                    <td>{row.mask}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Code Output */}
        <div className="panel output-panel">
          <div className="output-header">
            <h2>3. Generated Config</h2>
            <button className="btn-secondary">Copy</button>
          </div>
          <div className="code-editor">
            <pre><code>{cli}</code></pre>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
