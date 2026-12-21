import type { SensoriumRubrique, SensoriumServiceItem } from '../types/agent';

const AGENT_ROTATION = [
  'r1',
  'r2',
  'r3',
  'r4',
  'r5',
  'r6',
  'c1',
  'c2',
  'c3',
  'c4',
  'c5',
  'c6',
  'l1',
  'l2',
  'l3',
  'l4',
  'l5',
  'l6',
  'p1',
  'p2',
  'p3',
  'p4',
  'p5',
  'p6',
  's1',
  's2',
  's3',
  's4',
  's5',
  's6',
  'cm1',
  'cm2',
  'cm3',
  'cm4',
  'cm5',
  'cm6',
];

function buildServices(
  rubriqueSlug: string,
  count: number,
  definitions: Array<{ name: string; role: string }>,
  baseLatency = 24
): SensoriumServiceItem[] {
  return Array.from({ length: count }, (_, idx) => {
    const def = definitions[idx];
    const label = def?.name ?? `${rubriqueSlug.replace(/-/g, ' ')} Node ${idx + 1}`;
    const role =
      def?.role ??
      `Executes core ${rubriqueSlug.replace(/-/g, ' ')} domain operations under Zero-Trust telemetry.`;
    return {
      id: `${rubriqueSlug}-svc-${idx + 1}`,
      name: label,
      endpoint: `/api/v1/${rubriqueSlug}/s${idx + 1}`,
      status: idx === count - 1 && rubriqueSlug === 'flux-temps-reel-kafka' ? 'standby' : 'online',
      latencyMs: baseLatency + ((idx * 7) % 32),
      linkedAgentId: AGENT_ROTATION[(idx + rubriqueSlug.length) % AGENT_ROTATION.length],
      summary: role,
    };
  });
}

export const SENSORIUM_RUBRIQUES: SensoriumRubrique[] = [
  {
    id: 'patrimoine-cafm-gmao',
    title: 'CAFM & CMMS Asset Portfolio',
    count: 8,
    icon: 'factory',
    pillar: 'Showcase & Solutions',
    cluster: 'Maintenance & Buildings',
    description:
      'End-to-end management of real estate assets, preventive schedules, and field work orders.',
    services: buildServices('patrimoine-cafm-gmao', 8, [
      {
        name: 'Multi-Site Asset Inventory',
        role: 'Centralizes buildings, floors, and technical equipment trees across all campuses.',
      },
      {
        name: 'Preventive CMMS Scheduling',
        role: 'Auto-generates recurring inspection plans based on equipment hours and calendar rules.',
      },
      {
        name: 'Mobile Work Orders',
        role: 'Dispatches corrective and preventive maintenance tickets directly to field technicians.',
      },
      {
        name: 'Vendor Contracts & SLAs',
        role: 'Tracks third-party maintenance contracts, renewal dates, and response-time commitments.',
      },
      {
        name: 'Technical Compliance Register',
        role: 'Maintains mandatory statutory inspection logs for elevators, boilers, and electrical panels.',
      },
      {
        name: 'Manufacturer Warranty Tracking',
        role: 'Alerts procurement teams before OEM parts or equipment warranties expire.',
      },
      {
        name: 'Spare Parts & Inventory Control',
        role: 'Monitors warehouse stock levels and reserves critical consumables per work order.',
      },
      {
        name: 'Field Intervention History',
        role: 'Archives signed technician reports, labor hours, and root-cause resolutions per asset.',
      },
    ]),
  },
  {
    id: 'jumeau-numerique-bim',
    title: '3D BIM Digital Twin',
    count: 7,
    icon: 'layers',
    pillar: '3D Digital Twin',
    cluster: 'Spatial Modeling',
    description: '3D IFC/BIM model synchronization and real-time equipment localization.',
    services: buildServices('jumeau-numerique-bim', 7, [
      {
        name: 'WebGL IFC Rendering Engine',
        role: 'Streams and renders federated IFC 3D architectural models directly in the browser.',
      },
      {
        name: '3D Equipment Mapping',
        role: 'Pins live CMMS asset records and fault badges onto exact 3D spatial coordinates.',
      },
      {
        name: 'HVAC & Electrical Network Layers',
        role: 'Isolates ducting, chilled-water pipes, and busbars to trace upstream shutoff valves.',
      },
      {
        name: 'Floor & Zone Navigation',
        role: 'Provides instant camera fly-tos across buildings, levels, rooms, and technical shafts.',
      },
      {
        name: 'Space Occupancy Simulation',
        role: 'Models desk density, headcount shifts, and thermal loads before office reconfigurations.',
      },
      {
        name: 'Annotated Visual Inspection',
        role: 'Anchors 3D markup pins and inspection photos directly onto structural or MEP elements.',
      },
      {
        name: 'Technical Section Export',
        role: 'Slices 3D BIM cross-sections and exports dimensioned PDF blueprints for contractors.',
      },
    ]),
  },
  {
    id: 'supervision-iot-gtb',
    title: 'IoT & BMS Supervision',
    count: 7,
    icon: 'activity',
    pillar: '3D Digital Twin',
    cluster: 'Building Telemetry',
    description:
      'BACnet/Modbus/MQTT collection for thermal sensors, air quality, and utility meters.',
    services: buildServices('supervision-iot-gtb', 7, [
      {
        name: 'BACnet / IP Collector',
        role: 'Polls building automation controllers over BACnet/IP for HVAC and chiller telemetry.',
      },
      {
        name: 'MQTT Sensor Gateway',
        role: 'Ingests high-frequency wireless LoRaWAN and MQTT ambient sensor payloads.',
      },
      {
        name: 'Temperature & CO2 Monitoring',
        role: 'Tracks zone comfort KPIs including indoor temperature, humidity, and CO2 ppm.',
      },
      {
        name: 'Critical Threshold Alerts',
        role: 'Triggers real-time alarms when cold rooms, UPS units, or air handlers breach limits.',
      },
      {
        name: 'HVAC Setpoint Control',
        role: 'Applies scheduled or occupancy-driven setpoint overrides back to BMS controllers.',
      },
      {
        name: 'Sensor Drift Diagnostics',
        role: 'Detects frozen probes, calibration drift, and noisy readings across field IoT fleets.',
      },
      {
        name: 'Time-Series History',
        role: 'Compresses and stores multi-year telemetry curves for forensic root-cause replay.',
      },
    ]),
  },
  {
    id: 'efficacite-energetique',
    title: 'Energy Efficiency & Tertiary Decree',
    count: 6,
    icon: 'zap',
    pillar: '3D Digital Twin',
    cluster: 'Energy & ESG',
    description:
      'Multi-utility metering, OPERAT regulatory reporting, and carbon footprint optimization.',
    services: buildServices('efficacite-energetique', 6, [
      {
        name: 'Electricity & Gas Smart Metering',
        role: 'Aggregates 10-minute smart-meter curves across electricity, gas, and district heat.',
      },
      {
        name: 'Tertiary Decree Calculator',
        role: 'Computes French Décret Tertiaire 2030/2040/2050 reduction targets vs reference year.',
      },
      {
        name: 'Overconsumption Detection',
        role: 'Flags abnormal overnight baseloads, weekend HVAC runs, and peak-tariff spikes.',
      },
      {
        name: 'Scope 1-2 Carbon Accounting',
        role: 'Converts building fuel and grid kWh into audited tCO2e emissions using regional factors.',
      },
      {
        name: 'Energy Load Forecasting',
        role: 'Predicts short-term power demand using weather forecasts and occupancy schedules.',
      },
      {
        name: 'OPERAT Compliance Export',
        role: 'Formats and validates annual energy declarations for ADEME OPERAT submission.',
      },
    ]),
  },
  {
    id: 'flux-temps-reel-kafka',
    title: 'Real-Time Kafka Streams',
    count: 6,
    icon: 'network',
    pillar: 'Vision Dashboard',
    cluster: 'Streaming & Event Bus',
    description: 'High-throughput Kafka pipeline for telemetry events and instant notifications.',
    services: buildServices('flux-temps-reel-kafka', 6, [
      {
        name: 'Kafka Telemetry Broker',
        role: 'Routes partitioned telemetry and domain events across distributed Kafka topics.',
      },
      {
        name: 'Consumer Group Orchestrator',
        role: 'Balances stream partitions and monitors consumer lag across worker microservices.',
      },
      {
        name: 'Dead-Letter Replay Engine',
        role: 'Quarantines failed event payloads and replays them safely after schema or bug fixes.',
      },
      {
        name: 'Schema Registry Avro',
        role: 'Enforces backward-compatible Avro and JSON event contracts between producers and consumers.',
      },
      {
        name: 'Stream Anomaly Detector',
        role: 'Runs sliding-window aggregations to catch throughput drops or burst storms in real time.',
      },
      {
        name: 'Edge Buffer Synchronizer',
        role: 'Buffers site gateway events during WAN outages and drains backlogs once reconnected.',
      },
    ]),
  },
  {
    id: 'zero-trust-ztna',
    title: 'Zero-Trust Security (ZTNA)',
    count: 5,
    icon: 'shield',
    pillar: 'Showcase & Solutions',
    cluster: 'Identity & Access',
    description: 'Continuous mTLS access control, identity verification, and session isolation.',
    services: buildServices('zero-trust-ztna', 5, [
      {
        name: 'Zero-Trust mTLS Gateway',
        role: 'Terminates mutual TLS tunnels and verifies client certificates before routing API calls.',
      },
      {
        name: 'Device Posture Verification',
        role: 'Checks OS patch level, disk encryption, and endpoint agent health prior to login.',
      },
      {
        name: 'Signed Ephemeral Sessions',
        role: 'Issues short-lived, cryptographically bound tokens to prevent replay or hijacking.',
      },
      {
        name: 'Login Anomaly Detection',
        role: 'Scores sign-in attempts for impossible travel, credential stuffing, and TOR exits.',
      },
      {
        name: 'Network Micro-Segmentation',
        role: 'Isolates OT building networks from corporate workloads with least-privilege firewall rules.',
      },
    ]),
  },
  {
    id: 'conformite-dora-iso',
    title: 'DORA & ISO 27001 Compliance',
    count: 7,
    icon: 'lock',
    pillar: 'Showcase & Solutions',
    cluster: 'EU Governance',
    description: 'Immutable ICT incident traceability and audit evidence compliant with DORA Art. 24.',
    services: buildServices('conformite-dora-iso', 7, [
      {
        name: 'Timestamped Audit Log',
        role: 'Records every privileged mutation with actor, IP, payload diff, and UTC timestamp.',
      },
      {
        name: 'DORA ICT Risk Register',
        role: 'Catalogs critical ICT systems, failure scenarios, and mitigation owners under EU DORA.',
      },
      {
        name: 'Major Incident Reporting',
        role: 'Generates initial, intermediate, and final regulator incident dossiers automatically.',
      },
      {
        name: 'TLPT Resilience Testing',
        role: 'Coordinates threat-led penetration tests and tracks remediation of discovered findings.',
      },
      {
        name: 'Critical Third-Party Oversight',
        role: 'Monitors SaaS sub-processors, SLA compliance, and concentration risk scores.',
      },
      {
        name: 'Automated ISO 27001 Evidence',
        role: 'Collects continuous control proofs for Annex A encryption, access, and backup policies.',
      },
      {
        name: 'Cryptographic Log Signing',
        role: 'Chains audit records with SHA-256 Merkle proofs to guarantee tamper-evident integrity.',
      },
    ]),
  },
  {
    id: 'gestion-identites-rbac',
    title: 'Identity & RBAC Management',
    count: 6,
    icon: 'users',
    pillar: 'Global ERP View',
    cluster: 'IAM & Directories',
    description: 'SAML/OIDC SSO federation, granular role matrix, and multi-entity delegation.',
    services: buildServices('gestion-identites-rbac', 6, [
      {
        name: 'Multi-Tenant RBAC Matrix',
        role: 'Enforces fine-grained read/write/approve permissions per organization, site, and module.',
      },
      {
        name: 'SAML 2.0 SSO Connector',
        role: 'Federates enterprise authentication with Okta, Azure Entra ID, and Google Workspace.',
      },
      {
        name: 'Automated SCIM Provisioning',
        role: 'Syncs user onboarding, group memberships, and instant offboarding from HR directories.',
      },
      {
        name: 'Secure Invitation Manager',
        role: 'Issues expiring, role-scoped onboarding links for external contractors and auditors.',
      },
      {
        name: 'Hardware & TOTP MFA',
        role: 'Enforces FIDO2 security keys and TOTP multi-factor authentication on sensitive actions.',
      },
      {
        name: 'Periodic Access Review',
        role: 'Launches quarterly manager recertification campaigns to revoke stale user privileges.',
      },
    ]),
  },
  {
    id: 'cloud-souverain-ha',
    title: 'Sovereign Cloud & High Availability',
    count: 7,
    icon: 'server',
    pillar: 'Showcase & Solutions',
    cluster: 'EU Infrastructure',
    description: 'European multi-zone clusters with automatic failover and synchronous replication.',
    services: buildServices('cloud-souverain-ha', 7, [
      {
        name: 'Sovereign Kubernetes Cluster',
        role: 'Orchestrates containerized microservices on SecNumCloud-grade European bare-metal nodes.',
      },
      {
        name: 'Cross-Region EU Replication',
        role: 'Replicates transactional databases synchronously across isolated Frankfurt and Paris zones.',
      },
      {
        name: 'Anycast L7 Load Balancer',
        role: 'Distributes HTTPS ingress traffic with automatic TLS termination and DDoS scrubbing.',
      },
      {
        name: 'Immutable Encrypted Backups',
        role: 'Writes WORM-locked AES-256 database snapshots resilient against ransomware deletion.',
      },
      {
        name: '99.99% SLA Monitoring',
        role: 'Probes multi-region synthetic endpoints every 10 seconds to enforce uptime budgets.',
      },
      {
        name: 'Dedicated VPC Isolation',
        role: 'Segregates enterprise tenant compute and storage inside private virtual networks.',
      },
      {
        name: 'Disaster Recovery Plan (DRP)',
        role: 'Automates failover runbooks and validates RPO/RTO targets during scheduled drills.',
      },
    ]),
  },
  {
    id: 'analytics-bi-predictif',
    title: 'Analytics & Predictive BI',
    count: 7,
    icon: 'activity',
    pillar: 'Vision Dashboard',
    cluster: 'Business Intelligence',
    description: 'Executive dashboards, OPEX/CAPEX cost modeling, and equipment criticality scoring.',
    services: buildServices('analytics-bi-predictif', 7, [
      {
        name: 'Operational KPI Warehouse',
        role: 'Consolidates MTBF, MTTR, backlog aging, and SLA attainment into queryable OLAP cubes.',
      },
      {
        name: 'Predictive Maintenance Model',
        role: 'Forecasts asset failure probabilities and upcoming maintenance spikes over 90-day horizons.',
      },
      {
        name: 'Budget Variance Analysis',
        role: 'Compares actual maintenance spend against quarterly forecasts to flag cost overruns.',
      },
      {
        name: 'Equipment Criticality Scoring',
        role: 'Ranks assets by safety, business continuity, and replacement cost to guide investments.',
      },
      {
        name: 'Technician Workload Forecast',
        role: 'Projects crew capacity vs incoming work orders to balance shifts and subcontractors.',
      },
      {
        name: 'Executive PDF Report Export',
        role: 'Generates branded monthly board packs with KPIs, charts, and compliance summaries.',
      },
      {
        name: 'PowerBI / Looker Connector',
        role: 'Exposes governed read-only SQL/OData feeds for enterprise BI visualization tools.',
      },
    ]),
  },
  {
    id: 'erp-financier-budget',
    title: 'Financial ERP & OPEX Control',
    count: 6,
    icon: 'database',
    pillar: 'Global ERP View',
    cluster: 'Finance & Procurement',
    description:
      'Vendor purchase order matching, budget commitments, and multi-currency invoicing.',
    services: buildServices('erp-financier-budget', 6, [
      {
        name: 'Maintenance Spend Commitment',
        role: 'Reserves budget lines at work-order approval before supplier purchase orders are issued.',
      },
      {
        name: 'PO / Invoice Reconciliation',
        role: 'Performs 3-way matching between purchase orders, service receipts, and vendor invoices.',
      },
      {
        name: 'Multi-Site Cost Allocation',
        role: 'Splits shared facility expenses across cost centers by floor area, headcount, or meters.',
      },
      {
        name: 'Tenant Chargeback Tracking',
        role: 'Prepares itemized recoverable service-charge statements for commercial building tenants.',
      },
      {
        name: 'SAP / NetSuite Connector',
        role: 'Synchronizes GL accounts, cost centers, and approved vouchers with corporate ERP ledgers.',
      },
      {
        name: 'Multi-Year CAPEX Forecast',
        role: 'Models 5-to-10-year capital replacement plans for roofs, chillers, and vertical transport.',
      },
    ]),
  },
  {
    id: 'fiche-actif-360',
    title: '360° Asset Profile & Lifecycle',
    count: 7,
    icon: 'compass',
    pillar: '360° Asset Profile',
    cluster: 'Asset Registry',
    description:
      'Unified view of every asset with schematics, certificates, cumulative costs, and faults.',
    services: buildServices('fiche-actif-360', 7, [
      {
        name: 'Digital Equipment Passport',
        role: 'Aggregates serial numbers, commissioning specs, and lifecycle state into one asset card.',
      },
      {
        name: 'Unified Technical Hierarchy',
        role: 'Links parent systems, sub-assemblies, and spare parts across ISO 14224 taxonomy trees.',
      },
      {
        name: 'Total Cost of Ownership Engine',
        role: 'Rolls up purchase price, parts, labor, and energy spend to benchmark repair vs replace.',
      },
      {
        name: 'Failure & Repair Timeline',
        role: 'Displays a chronological audit feed of breakdowns, alarms, and completed interventions.',
      },
      {
        name: 'Manuals & As-Built Vault',
        role: 'Stores versioned O&M manuals, wiring diagrams, and CE conformity certificates.',
      },
      {
        name: 'Field QR Code & NFC',
        role: 'Links physical QR/NFC asset tags directly to mobile equipment history and fault intake.',
      },
      {
        name: 'Automated Obsolescence Index',
        role: 'Scores aging hardware using manufacturer end-of-support dates and failure frequency.',
      },
    ]),
  },
  {
    id: 'maintenance-predictive-ia',
    title: 'AI Predictive Maintenance',
    count: 6,
    icon: 'cpu',
    pillar: 'AI Copilot',
    cluster: 'Artificial Intelligence',
    description: 'Early detection of weak failure signals before operational downtime occurs.',
    services: buildServices('maintenance-predictive-ia', 6, [
      {
        name: 'Vibration Anomaly Detection',
        role: 'Analyzes motor and pump FFT spectra to catch bearing wear weeks before breakdown.',
      },
      {
        name: 'Remaining Useful Life Forecast',
        role: 'Estimates days remaining before critical component degradation crosses risk limits.',
      },
      {
        name: 'Multi-Sensor Alert Correlation',
        role: 'Clusters thermal, current, and pressure anomalies to suppress false-positive alarms.',
      },
      {
        name: 'Spare Parts Recommendation',
        role: 'Suggests exact replacement kits and tools based on predicted fault signatures.',
      },
      {
        name: 'Continuous Historical Learning',
        role: 'Retrains failure-prediction models from closed technician root-cause feedback.',
      },
      {
        name: 'Technician Diagnostic Copilot',
        role: 'Guides field engineers step-by-step through probable causes and test procedures.',
      },
    ]),
  },
  {
    id: 'copilot-ia-agents',
    title: 'AI Copilot & Autonomous Agents',
    count: 7,
    icon: 'bot',
    pillar: 'AI Copilot',
    cluster: 'AI Orchestration',
    description:
      'Conversational copilot and coordinated execution across all 36 specialized agents.',
    services: buildServices('copilot-ia-agents', 7, [
      {
        name: 'Gemini Intent Router',
        role: 'Parses natural-language operator commands and routes tasks to the right specialized agent.',
      },
      {
        name: 'Action Plan Generator',
        role: 'Synthesizes prioritized multi-step remediation plans from live service and agent telemetry.',
      },
      {
        name: 'Service Report Summarizer',
        role: 'Condenses lengthy technician notes and shift logs into clean executive briefings.',
      },
      {
        name: 'RFP Drafting Assistant',
        role: 'Drafts technical facility-management tender specifications from asset inventory metrics.',
      },
      {
        name: 'Automated Ticket Triage',
        role: 'Classifies incoming occupant requests by trade, urgency, and SLA tier automatically.',
      },
      {
        name: 'Organization Context Memory',
        role: 'Retains tenant policies, SLA priorities, and recent incident outcomes across sessions.',
      },
      {
        name: 'Ethical Guardrail Controller',
        role: 'Screens AI prompts and outputs for PII leakage, policy violations, and hallucinated actions.',
      },
    ]),
  },
  {
    id: 'portail-occupants-services',
    title: 'Occupant Portal & Service Requests',
    count: 6,
    icon: 'globe',
    pillar: '360° Asset Profile',
    cluster: 'User Experience',
    description: '3-click incident reporting, room booking, and real-time resolution tracking.',
    services: buildServices('portail-occupants-services', 6, [
      {
        name: 'Self-Service Ticket Portal',
        role: 'Lets building occupants report comfort, cleaning, or IT faults in three guided clicks.',
      },
      {
        name: 'Live Resolution Tracking',
        role: 'Shows requesters real-time ticket status, assigned technician ETA, and resolution notes.',
      },
      {
        name: 'Room & Desk Booking',
        role: 'Manages meeting room reservations, hot-desking floorplans, and AV equipment checks.',
      },
      {
        name: 'Post-Closure Satisfaction Surveys',
        role: 'Collects 1-click CSAT ratings and feedback comments immediately after ticket closure.',
      },
      {
        name: 'Push & Email Notifications',
        role: 'Delivers branded status updates across email, Slack, Teams, and mobile push channels.',
      },
      {
        name: 'Occupant Knowledge Base',
        role: 'Provides searchable self-help guides for workplace facilities, access, and onboarding.',
      },
    ]),
  },
  {
    id: 'mobilite-terrain-offline',
    title: 'Field Mobility & Offline Mode',
    count: 6,
    icon: 'laptop',
    pillar: 'Vision Dashboard',
    cluster: 'Field Applications',
    description: 'Synchronized PWA and mobile app for technicians in basements or zero-signal zones.',
    services: buildServices('mobilite-terrain-offline', 6, [
      {
        name: 'Encrypted IndexedDB Cache',
        role: 'Stores assigned work orders, checklists, and manuals offline inside encrypted browser storage.',
      },
      {
        name: 'Differential Synchronization',
        role: 'Uploads only changed field records and resolves offline edit conflicts on reconnect.',
      },
      {
        name: 'Customer E-Signature',
        role: 'Captures legally timestamped site-manager sign-off directly on mobile touchscreens.',
      },
      {
        name: 'Annotated Photo Capture',
        role: 'Compresses before/after intervention photos with arrows, callouts, and GPS EXIF tags.',
      },
      {
        name: 'Barcode & RFID Scanner',
        role: 'Scans equipment barcodes and spare-part SKUs via device camera or Bluetooth readers.',
      },
      {
        name: 'Geolocated Timesheets',
        role: 'Logs travel, on-site wrench time, and check-in coordinates for payroll and billing.',
      },
    ]),
  },
  {
    id: 'securite-physique-controle',
    title: 'Physical Security & Access Control',
    count: 6,
    icon: 'shield-alert',
    pillar: 'Showcase & Solutions',
    cluster: 'Site Security',
    description: 'Badge supervision, perimeter video surveillance, and visitor management.',
    services: buildServices('securite-physique-controle', 6, [
      {
        name: 'Badge & Clearance Manager',
        role: 'Provisions RFID access rights and revokes lost badges across turnstiles and secure doors.',
      },
      {
        name: 'Visitor & QR Registration',
        role: 'Pre-registers guests, issues timed QR passes, and notifies hosts upon lobby check-in.',
      },
      {
        name: 'Intrusion Alarm Correlation',
        role: 'Correlates forced-door alerts with badge logs and motion sensors for security SOC teams.',
      },
      {
        name: 'ONVIF Camera Supervision',
        role: 'Monitors IP camera streams, NVR storage health, and perimeter tampering events.',
      },
      {
        name: 'Fire Safety Register',
        role: 'Maintains digital SSI fire-panel tests, extinguisher checks, and evacuation drill logs.',
      },
      {
        name: 'Multi-Zone Evacuation Alert',
        role: 'Broadcasts emergency muster instructions and live headcounts to fire wardens.',
      },
    ]),
  },
  {
    id: 'orchestration-workflows-api',
    title: 'Workflow & Webhook Orchestration',
    count: 7,
    icon: 'wrench',
    pillar: 'Global ERP View',
    cluster: 'Automation',
    description: 'No-code rule engine connecting third-party APIs, human approvals, and notifications.',
    services: buildServices('orchestration-workflows-api', 7, [
      {
        name: 'Event-Driven Rule Engine',
        role: 'Evaluates telemetry, ticket, and SLA triggers to launch automated multi-step workflows.',
      },
      {
        name: 'HMAC-Signed Webhook Connector',
        role: 'Delivers tamper-verified outbound webhooks to external SaaS and ERP endpoints.',
      },
      {
        name: 'Multi-Level Approval Queue',
        role: 'Routes high-value quotes and critical overrides through sequential manager sign-offs.',
      },
      {
        name: 'Distributed Cron Scheduler',
        role: 'Executes timezone-aware recurring jobs with leader election to prevent duplicate runs.',
      },
      {
        name: 'Retry & Recovery Manager',
        role: 'Applies exponential backoff and circuit breakers when downstream partner APIs fail.',
      },
      {
        name: 'Detailed Execution Log',
        role: 'Captures step-by-step workflow inputs, outputs, latency, and error traces for debugging.',
      },
      {
        name: 'Encrypted Environment Variables',
        role: 'Injects AES-encrypted API credentials into workflow steps without exposing plaintext secrets.',
      },
    ]),
  },
  {
    id: 'connecteurs-erp-it',
    title: 'ERP Connectors & API Ecosystem',
    count: 6,
    icon: 'plug',
    pillar: 'Global ERP View',
    cluster: 'Integrations',
    description:
      'Certified REST/GraphQL gateways for Google Workspace, Microsoft 365, Stripe, and SAP.',
    services: buildServices('connecteurs-erp-it', 6, [
      {
        name: 'Google Workspace Connector',
        role: 'Syncs Gmail alerts, Google Calendar technician dispatches, and Drive maintenance folders.',
      },
      {
        name: 'Stripe & PayPal Gateway',
        role: 'Processes tenant service payments, subscription billing, and automated invoice payouts.',
      },
      {
        name: 'HubSpot CRM Sync',
        role: 'Synchronizes client accounts, facility contracts, and upsell leads with HubSpot CRM.',
      },
      {
        name: 'Microsoft Entra ID Connector',
        role: 'Links Microsoft 365 calendars, Teams notifications, and Entra security groups.',
      },
      {
        name: 'Public OpenAPI 3.1 Gateway',
        role: 'Exposes documented REST endpoints with OAuth2 scopes for custom partner integrations.',
      },
      {
        name: 'API Rate & Quota Limiter',
        role: 'Protects platform stability with per-tenant token buckets and burst throttling.',
      },
    ]),
  },
  {
    id: 'gouvernance-sla-qualite',
    title: 'SLA Governance & Service Quality',
    count: 5,
    icon: 'target',
    pillar: '360° Asset Profile',
    cluster: 'Quality & Audit',
    description: 'Contractual tracking of response time commitments and automated SLA penalties.',
    services: buildServices('gouvernance-sla-qualite', 5, [
      {
        name: 'Real-Time SLA Timer',
        role: 'Computes business-hour response and resolution countdowns per contract priority tier.',
      },
      {
        name: 'Automated Delay Escalations',
        role: 'Alerts supervisors and swaps backup vendors when tickets approach 80% SLA consumption.',
      },
      {
        name: 'Contract Penalty Calculator',
        role: 'Calculates contractual credit notes automatically whenever vendor SLA targets are missed.',
      },
      {
        name: 'Field Quality Audits',
        role: 'Schedules random post-work inspection checklists to score workmanship and safety compliance.',
      },
      {
        name: 'Vendor Performance Scorecard',
        role: 'Ranks maintenance subcontractors by first-time fix rate, SLA adherence, and CSAT.',
      },
    ]),
  },
];

export const SENSORIUM_TOTAL_SERVICES = SENSORIUM_RUBRIQUES.reduce(
  (sum, r) => sum + r.services.length,
  0
);

export interface SensoriumModePill {
  id: string;
  label: string;
  targetView: 'services' | 'orbit';
  pillarFilter?: SensoriumRubrique['pillar'];
}

export const SENSORIUM_MODE_PILLS: SensoriumModePill[] = [
  {
    id: 'pill-showcase',
    label: 'Showcase & Solutions',
    targetView: 'services',
    pillarFilter: 'Showcase & Solutions',
  },
  {
    id: 'pill-erp',
    label: 'Global ERP View',
    targetView: 'services',
    pillarFilter: 'Global ERP View',
  },
  {
    id: 'pill-vision',
    label: 'Vision Dashboard',
    targetView: 'services',
    pillarFilter: 'Vision Dashboard',
  },
  {
    id: 'pill-profile360',
    label: '360° Asset Profile',
    targetView: 'services',
    pillarFilter: '360° Asset Profile',
  },
  {
    id: 'pill-twin',
    label: '3D Digital Twin',
    targetView: 'services',
    pillarFilter: '3D Digital Twin',
  },
  {
    id: 'pill-copilot',
    label: 'AI Copilot · Orbit',
    targetView: 'orbit',
    pillarFilter: 'AI Copilot',
  },
];

