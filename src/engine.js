/**
 * Cisco IOS Configuration Engine v2.0
 * 
 * Handles almost any address schema format (CSV) with fuzzy column detection,
 * auto device-type inference, and comprehensive IOS command generation.
 */

// ============================================================
// SECTION 1: FUZZY COLUMN DETECTION
// ============================================================

const COLUMN_PATTERNS = {
  device: [
    /^(enhed|device|host|navn|name|hostname|router|switch|enhedsnavn|unit|equipment|udstyr)/i,
    /^(node|apparat)/i,
  ],
  ip: [
    /^(ip|adresse|address|ipaddress|ipadresse|ipaddr|ip.?addr)/i,
    /^(netv.?rk|network)$/i,
  ],
  mask: [
    /^(subnet|mask|maske|subnetmask|subnetmaske|netmask|netmaske|sm)/i,
    /^(prefix|cidr)/i,
  ],
  vlan: [
    /^(vlan|vlan.?id|vid|vlan.?nr|vlan.?nummer|vlan.?number)/i,
  ],
  iface: [
    /^(interface|port|int|iface|fa|gi|eth|serial|s\d|f\d|g\d|e\d)/i,
    /^(forbindelse|tilslutning|connection)/i,
  ],
  description: [
    /^(desc|description|beskrivelse|note|notes|comment|kommentar|label|function|funktion)/i,
  ],
  gateway: [
    /^(gateway|gw|default.?gw|default.?gateway|std.?gateway|default.?route)/i,
  ],
  type: [
    /^(type|enhedstype|devicetype|device.?type|kategori|category)/i,
  ],
  vlanName: [
    /^(vlan.?name|vlan.?navn|netv.?rksnavn|network.?name)/i,
  ],
  speed: [
    /^(speed|hastighed|bandwidth|b.?ndbredde)/i,
  ],
  duplex: [
    /^(duplex)/i,
  ],
  nativeVlan: [
    /^(native|native.?vlan|nativ)/i,
  ],
  trunkAllowed: [
    /^(allowed|trunk.?allowed|tilladt|allowed.?vlan)/i,
  ],
  portMode: [
    /^(mode|port.?mode|switchport.?mode|trunk|access)/i,
  ],
  dhcp: [
    /^(dhcp|dhcp.?pool|pool)/i,
  ],
  shutdown: [
    /^(shut|shutdown|disabled|deaktiveret|aktiv|active|enabled|status)/i,
  ],
};

function detectColumns(headerRow) {
  const headers = headerRow.split(',').map(h => h.trim());
  const normalized = headers.map(h => h.replace(/[^a-zA-Z0-9æøåÆØÅ]/g, '').toLowerCase());
  
  const mapping = {};
  
  for (const [field, patterns] of Object.entries(COLUMN_PATTERNS)) {
    for (let i = 0; i < normalized.length; i++) {
      for (const pattern of patterns) {
        if (pattern.test(normalized[i])) {
          mapping[field] = i;
          break;
        }
      }
      if (mapping[field] !== undefined) break;
    }
  }

  // Fallback: if no interface column found, check if any column contains slash patterns like Gi0/0
  if (mapping.iface === undefined) {
    // scan first data row later
  }

  return { mapping, rawHeaders: headers };
}


// ============================================================
// SECTION 2: SMART CSV PARSER
// ============================================================

function smartSplit(line) {
  // Handle quoted CSV fields (e.g. "some, value")
  const result = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function isLikelyInterface(value) {
  return /^(fa|gi|g|f|e|se|s|lo|vlan|port|eth|te|twe)/i.test(value) ||
         /\d+\/\d+/.test(value);
}

function isLikelyIP(value) {
  return /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value);
}

function isLikelyMask(value) {
  if (!isLikelyIP(value)) return false;
  const octets = value.split('.').map(Number);
  // Common subnet masks start with 255
  return octets[0] === 255;
}

function cidrToMask(prefix) {
  const n = parseInt(prefix);
  if (isNaN(n) || n < 0 || n > 32) return null;
  const mask = (0xFFFFFFFF << (32 - n)) >>> 0;
  return [
    (mask >>> 24) & 0xFF,
    (mask >>> 16) & 0xFF,
    (mask >>> 8) & 0xFF,
    mask & 0xFF,
  ].join('.');
}

export function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
  if (lines.length < 2) return [];

  const { mapping } = detectColumns(lines[0]);

  // If we still haven't found some columns, try auto-detection from first data row
  const firstDataValues = smartSplit(lines[1]);

  // Auto-detect by scanning values if headers didn't match
  if (mapping.iface === undefined) {
    for (let i = 0; i < firstDataValues.length; i++) {
      if (isLikelyInterface(firstDataValues[i]) && mapping.device !== i) {
        mapping.iface = i;
        break;
      }
    }
  }
  if (mapping.ip === undefined) {
    for (let i = 0; i < firstDataValues.length; i++) {
      if (isLikelyIP(firstDataValues[i]) && !isLikelyMask(firstDataValues[i])) {
        mapping.ip = i;
        break;
      }
    }
  }
  if (mapping.mask === undefined) {
    for (let i = 0; i < firstDataValues.length; i++) {
      if (isLikelyMask(firstDataValues[i]) && i !== mapping.ip) {
        mapping.mask = i;
        break;
      }
    }
  }

  const get = (vals, field) => {
    if (mapping[field] === undefined) return '';
    return vals[mapping[field]] || '';
  };

  return lines.slice(1).map(line => {
    const vals = smartSplit(line);

    let ip = get(vals, 'ip');
    let mask = get(vals, 'mask');

    // Handle CIDR notation in IP field (e.g. 192.168.1.1/24)
    if (ip.includes('/')) {
      const parts = ip.split('/');
      ip = parts[0];
      if (!mask) mask = cidrToMask(parts[1]);
    }
    // Handle /prefix in mask column
    if (mask.startsWith('/')) {
      mask = cidrToMask(mask.substring(1));
    }

    // Detect port mode from explicit column or from context
    let portMode = get(vals, 'portMode').toLowerCase();
    const iface = get(vals, 'iface');
    const vlan = get(vals, 'vlan');
    
    // Auto-detect trunk if "trunk" in mode column or allowed vlans present
    if (!portMode) {
      const trunkAllowed = get(vals, 'trunkAllowed');
      if (trunkAllowed) portMode = 'trunk';
    }

    // Detect shutdown status
    let shutdownVal = get(vals, 'shutdown').toLowerCase();
    let isShutdown = false;
    if (/^(shut|yes|true|1|disabled|deaktiv|inactive|nej)/.test(shutdownVal)) {
      isShutdown = true;
    }

    return {
      device: get(vals, 'device'),
      ip,
      mask,
      vlan,
      iface,
      description: get(vals, 'description'),
      gateway: get(vals, 'gateway'),
      type: get(vals, 'type'),
      vlanName: get(vals, 'vlanName'),
      speed: get(vals, 'speed'),
      duplex: get(vals, 'duplex'),
      nativeVlan: get(vals, 'nativeVlan'),
      trunkAllowed: get(vals, 'trunkAllowed'),
      portMode,
      dhcp: get(vals, 'dhcp'),
      isShutdown,
    };
  });
}


// ============================================================
// SECTION 3: DEVICE TYPE INFERENCE
// ============================================================

function inferDeviceType(deviceName, rows) {
  // Check explicit type column first
  for (const row of rows) {
    const t = (row.type || '').toLowerCase();
    if (/router|ruter/.test(t)) return 'router';
    if (/switch|sw/.test(t)) return 'switch';
    if (/l3|layer.?3|multilayer/.test(t)) return 'l3switch';
  }

  const name = deviceName.toLowerCase();
  if (/^r\d|router|rtr|ruter/.test(name)) return 'router';
  if (/^sw|switch|s\d/.test(name)) return 'switch';
  if (/^mls|l3|multilayer/.test(name)) return 'l3switch';

  // Inference from interfaces: subinterfaces = router
  for (const row of rows) {
    if (row.iface && row.iface.includes('.')) return 'router';
    if (row.iface && /^(se|serial)/i.test(row.iface)) return 'router';
  }

  // If it has VLANs assigned to ports without IPs, probably a switch
  const hasSwitchPorts = rows.some(r => r.vlan && !r.ip && r.iface);
  if (hasSwitchPorts) return 'switch';

  return 'router'; // default assumption
}


// ============================================================
// SECTION 4: CLI GENERATION ENGINE
// ============================================================

function generateDeviceConfig(deviceName, rows, deviceType) {
  const lines = [];
  const ln = (s) => lines.push(s);

  ln(`! ${'='.repeat(50)}`);
  ln(`! Configuration for: ${deviceName}`);
  ln(`! Device type: ${deviceType.toUpperCase()}`);
  ln(`! Generated: ${new Date().toLocaleString()}`);
  ln(`! ${'='.repeat(50)}`);
  ln('');
  ln('enable');
  ln('configure terminal');
  ln('');

  // --- Hostname ---
  ln(`hostname ${deviceName}`);
  ln('!');

  // --- Basic security (always include) ---
  ln('no ip domain-lookup');
  ln('!');

  // --- Collect unique VLANs ---
  const vlans = new Map(); // vlanId -> name
  for (const row of rows) {
    if (row.vlan) {
      const existing = vlans.get(row.vlan);
      if (!existing) {
        vlans.set(row.vlan, row.vlanName || `VLAN_${row.vlan}`);
      } else if (row.vlanName) {
        vlans.set(row.vlan, row.vlanName);
      }
    }
  }

  // --- VLAN Database (switches and L3 switches) ---
  if (deviceType !== 'router' && vlans.size > 0) {
    ln('! --- VLAN Database ---');
    for (const [vid, vname] of vlans) {
      ln(`vlan ${vid}`);
      ln(`  name ${vname}`);
      ln('exit');
      ln('!');
    }
    ln('');
  }

  // --- Interface Configuration ---
  ln('! --- Interface Configuration ---');

  for (const row of rows) {
    if (!row.iface) continue;

    const isSubinterface = row.iface.includes('.');
    const isSVI = /^vlan/i.test(row.iface);
    const isLoopback = /^lo/i.test(row.iface);
    const isTrunk = row.portMode === 'trunk';
    const isAccess = !isTrunk && row.vlan && !row.ip && !isSVI;

    ln(`interface ${row.iface}`);

    // Description
    if (row.description) {
      ln(`  description ${row.description}`);
    } else {
      // Auto-generate a helpful description
      if (isSubinterface) {
        ln(`  description Sub-interface VLAN ${row.vlan || row.iface.split('.')[1]}`);
      } else if (isSVI) {
        ln(`  description Management/Gateway VLAN ${row.iface.replace(/\D/g, '')}`);
      } else if (isAccess && row.vlan) {
        ln(`  description Access port VLAN ${row.vlan}`);
      } else if (isTrunk) {
        ln(`  description Trunk link`);
      }
    }

    // Router subinterface encapsulation
    if (isSubinterface && deviceType === 'router') {
      const subId = row.iface.split('.')[1];
      ln(`  encapsulation dot1Q ${subId}`);
    }

    // IP Address
    if (row.ip && row.mask) {
      ln(`  ip address ${row.ip} ${row.mask}`);
    }

    // Switchport configuration
    if (deviceType !== 'router' && !isSVI && !isLoopback) {
      if (isTrunk) {
        ln('  switchport mode trunk');
        if (row.nativeVlan) {
          ln(`  switchport trunk native vlan ${row.nativeVlan}`);
        }
        if (row.trunkAllowed) {
          ln(`  switchport trunk allowed vlan ${row.trunkAllowed}`);
        }
      } else if (isAccess) {
        ln('  switchport mode access');
        ln(`  switchport access vlan ${row.vlan}`);
      }
    }

    // Speed and duplex
    if (row.speed) ln(`  speed ${row.speed}`);
    if (row.duplex) ln(`  duplex ${row.duplex}`);

    // Shutdown state
    if (row.isShutdown) {
      ln('  shutdown');
    } else {
      ln('  no shutdown');
    }

    ln('exit');
    ln('!');
  }
  ln('');

  // --- DHCP Pools ---
  const dhcpRows = rows.filter(r => r.dhcp);
  if (dhcpRows.length > 0) {
    ln('! --- DHCP Configuration ---');
    for (const row of dhcpRows) {
      const poolName = row.dhcp || `POOL_${row.vlan || 'DEFAULT'}`;
      if (row.ip && row.mask) {
        // Calculate network address (rough: just use the IP with last octet = 0)
        const octets = row.ip.split('.');
        const networkAddr = `${octets[0]}.${octets[1]}.${octets[2]}.0`;
        
        ln(`ip dhcp pool ${poolName}`);
        ln(`  network ${networkAddr} ${row.mask}`);
        ln(`  default-router ${row.ip}`);
        ln(`  dns-server 8.8.8.8`);
        ln('exit');
        ln('!');

        // Exclude the gateway address
        ln(`ip dhcp excluded-address ${row.ip}`);
        ln('!');
      }
    }
    ln('');
  }

  // --- Default Gateway (switches) ---
  if (deviceType === 'switch') {
    const gwRow = rows.find(r => r.gateway);
    if (gwRow) {
      ln('! --- Default Gateway ---');
      ln(`ip default-gateway ${gwRow.gateway}`);
      ln('!');
      ln('');
    }
  }

  // --- Default Route (routers) ---
  if (deviceType === 'router') {
    const gwRow = rows.find(r => r.gateway);
    if (gwRow) {
      ln('! --- Default Route ---');
      ln(`ip route 0.0.0.0 0.0.0.0 ${gwRow.gateway}`);
      ln('!');
      ln('');
    }
  }

  // --- End ---
  ln('end');
  ln('write memory');
  ln('');

  return lines.join('\n');
}


// ============================================================
// SECTION 5: ORCHESTRATOR
// ============================================================

export function generateAllConfigs(data) {
  if (!data || data.length === 0) return { full: '! No data loaded.\n', devices: {} };

  // Group rows by device
  const deviceMap = {};
  for (const row of data) {
    if (!row.device) continue;
    if (!deviceMap[row.device]) deviceMap[row.device] = [];
    deviceMap[row.device].push(row);
  }

  const deviceConfigs = {};
  let fullConfig = '';

  for (const [name, rows] of Object.entries(deviceMap)) {
    const deviceType = inferDeviceType(name, rows);
    const config = generateDeviceConfig(name, rows, deviceType);
    deviceConfigs[name] = { config, type: deviceType, rowCount: rows.length };
    fullConfig += config + '\n';
  }

  return { full: fullConfig, devices: deviceConfigs };
}
