import React, { useState, useEffect, useMemo } from "react";
import { 
  Activity, 
  Shield, 
  Globe, 
  Zap, 
  Server, 
  Database, 
  Users, 
  Settings, 
  Menu,
  Search,
  Download,
  Target,
  RotateCcw,
  Eye,
  LogIn,
  Layers,
  ChevronRight,
  ChevronDown,
  X,
  Compass,
  Cpu,
  Lock,
  Sparkles,
  SlidersHorizontal,
  FolderTree,
  Sun,
  Moon,
  Monitor,
  FileSpreadsheet,
  FileText,
  Wifi,
  WifiOff,
  Crown,
  Languages,
  Smartphone,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Bot,
  Factory,
  BatteryCharging,
  Workflow,
  ShieldAlert,
  PlugZap,
  LayoutGrid,
  Orbit
} from "lucide-react";

import { useLanguage } from "../App";
import { translations } from "../i18n/translations";
import { generateInfrastructureReport, exportStrategicDashboardPDF, exportDashboardDataCSV } from "../utils/pdfGenerator";
import { logout } from "../firebase";
import SensoriumLogo from "./SensoriumLogo";
import QuickSetupDrawer from "./QuickSetupDrawer";
import SubscriptionPricingModal from "./SubscriptionPricingModal";
import TerminalStatusBadge from "./TerminalStatusBadge";
import { useRbac, ROLE_LABELS, ROLE_COLORS, RbacRole } from "../bridge/useRbac";
import EnterpriseLoginModal from "./EnterpriseLoginModal";
import UserProfileModal from "./UserProfileModal";
import MasterHeader from "./MasterHeader";
import DashboardFooter from "./DashboardFooter";
import ErpTelemetryStack from "./ErpTelemetryStack";

export interface SidebarServiceItem {
  id: string;
  label: string;
  page: string;
  badge?: string;
  badgeType?: "live" | "ia" | "svg" | "paypal" | "stream" | "fips" | "default";
  keywords?: string;
}

export interface SidebarServiceGroup {
  id: string;
  name: string;
  icon: React.ElementType;
  items: SidebarServiceItem[];
}

export const SENSORIUM_SERVICE_SUITE: SidebarServiceGroup[] = [
  {
    id: "grp-showcase",
    name: "Vitrine Publique & Documentation",
    icon: Globe,
    items: [
      { id: "showcase-portal", label: "Portail Vitrine Principal", page: "portal", badge: "Web", badgeType: "default", keywords: "vitrine site public accueil web landing portail" },
      { id: "showcase-solutions", label: "Solutions Métiers & Bâtiment", page: "site-viewer", badge: "Solutions", badgeType: "live", keywords: "solutions tertiaire usine datacenter hopitaux batiments" },
      { id: "showcase-sectors", label: "Secteurs d'Activité Spécialisés", page: "site-viewer", badge: "Secteurs", badgeType: "default", keywords: "secteurs industrie finance banques sante tertiaire" },
      { id: "showcase-pillars", label: "6 Piliers & Topologie Industrielle", page: "site-viewer", badge: "6 Piliers", badgeType: "ia", keywords: "6 piliers architecture edge ai streaming ztna conformite" },
      { id: "showcase-demo", label: "Démonstrateur Interactif", page: "site-viewer", badge: "Sandbox", badgeType: "live", keywords: "demo demonstrateur bac a sable test interactif" },
      { id: "showcase-roi", label: "Simulateur ROI & Gains Énergie", page: "site-viewer", badge: "ROI", badgeType: "live", keywords: "roi rentabilite economies opex tco retour investissement" },
      { id: "showcase-pricing", label: "Grille Tarifaire & Forfaits", page: "pricing", badge: "Tarifs", badgeType: "default", keywords: "tarifs plans abonnements free starter pro enterprise pricing" },
      { id: "showcase-devs", label: "Documentation Développeurs & APIs", page: "site-viewer", badge: "API Docs", badgeType: "ia", keywords: "developers api rest graphql kafka avro webhooks dev docs" },
      { id: "showcase-security", label: "Livre Blanc Cybersécurité", page: "site-viewer", badge: "DORA/FIPS", badgeType: "fips", keywords: "securite livre blanc whitepaper dora fips anssi rgpd soc2" },
      { id: "showcase-reviews", label: "Témoignages & Études de Cas", page: "site-viewer", badge: "Clients", badgeType: "default", keywords: "temoignages etudes de cas retours clients axa caisse depots" },
      { id: "showcase-lifecycle", label: "Cycle de Vie & Jumeau CAFM", page: "site-viewer", badge: "Jumeau", badgeType: "default", keywords: "cycle de vie jumeau lifecycle bim cafm gmao" },
      { id: "showcase-legal", label: "Mentions Légales & Gouvernance", page: "site-viewer", badge: "Légal", badgeType: "default", keywords: "mentions legales cgu regles conformite rgpd souverainete" }
    ]
  },
  {
    id: "grp-overview",
    name: "Overview & ERP",
    icon: Layers,
    items: [
      { id: "ov-agent-orbit", label: "🤖 36 Agents IA — Écosystème Orbit", page: "agent-orbit", badge: "36 Agents", badgeType: "ia", keywords: "agent orbit ia research content publish sales community loop automatisation agents swarm 36 claude code" },
      { id: "ov-general", label: "Unified Dashboard & KPIs", page: "overview", badge: "Live", badgeType: "live", keywords: "cockpit metrics global home erp kpi dashboard" },
      { id: "ov-glass", label: "✨ Vision Dashboard (Image)", page: "overview", badge: "Vision", badgeType: "live", keywords: "vision mockup image glass dashboard reference executive kpi cafm pro" },
      { id: "ov-master", label: "Master Control Panel (CEO/CTO)", page: "master-control", badge: "Command", badgeType: "live", keywords: "master control ceo cto executive tenants billing sockets db waste traffic server status command center" },
      { id: "ov-floorplan", label: "2D Building Floor Plan (CAFM)", page: "overview", badge: "2D SVG", badgeType: "svg", keywords: "floor plan campus datacenter svg rooms" },
      { id: "ov-map", label: "Global POP Map", page: "overview", keywords: "map geography nodes pop points presence" },
      { id: "ov-cafm", label: "CAFM & Space Management", page: "overview", keywords: "buildings maintenance facility management" },
      { id: "ov-stock", label: "Hardware Stock & Logistics", page: "overview", keywords: "inventory hardware spare parts sku stock" },
      { id: "ov-hr", label: "Personnel & On-Call Shifts", page: "overview", keywords: "teams technicians shifts schedule hr staff" },
      { id: "ov-telemetry", label: "Global Telemetry", page: "overview", keywords: "streams bandwidth latency health telemetry" }
    ]
  },
  {
    id: "grp-spider-cafm",
    name: "Digital Twin & Cockpit 3D",
    icon: Compass,
    items: [
      { id: "spider-portal", label: "Site Public SENSORIUM", page: "portal", badge: "Web", badgeType: "default", keywords: "sensorium site principal web landing vitrine twin accueil portal" },
      { id: "spider-cockpit", label: "Cockpit 3D & Actionneurs CVC", page: "cockpit", badge: "Live 3D", badgeType: "live", keywords: "sensorium cockpit 3d twin valves lighting hvac actuators" },
      { id: "spider-vault", label: "Coffre-fort Éphémère ZTNA", page: "vault", badge: "Vault", badgeType: "ia", keywords: "vault zero trust ephemeral passcodes biometric access security" },
      { id: "spider-esg", label: "Télémétrie Carbone & CSRD", page: "esg-carbon", badge: "CSRD", badgeType: "default", keywords: "esg csrd carbon scope 1 2 3 grafana observability audit" },
      { id: "spider-arch", label: "Topologie & Piliers Système", page: "architecture", badge: "Archi", badgeType: "ia", keywords: "sensorium architecture topology pillars system" }
    ]
  },
  {
    id: "grp-compute",
    name: "Silicon & Edge Compute",
    icon: Cpu,
    items: [
      { id: "com-mon", label: "Silicon CPU / RAM Monitoring", page: "compute", badge: "Live", badgeType: "live", keywords: "cpu memory load processors thermal hardware" },
      { id: "ai-studio", label: "🤖 AI Artifacts IDE & Copilot", page: "ai-studio", badge: "IDE", badgeType: "ia", keywords: "ai artifacts ide code documents sheet editor copilote claude sonnet split-screen" },
      { id: "com-grnd", label: "Grounded AI Assistant (Gemini)", page: "compute", badge: "AI", badgeType: "ia", keywords: "artificial intelligence assistant grounded gemini ai" },
      { id: "com-1", label: "Edge Workers (V8 Isolates)", page: "compute", keywords: "serverless v8 isolate functions microservices workers" },
      { id: "com-2", label: "KV Storage (Key-Value)", page: "compute", keywords: "key value ultra fast storage distributed cache kv" },
      { id: "com-3", label: "Durable Objects (Stateful)", page: "compute", keywords: "durable objects persistent state coordination stateful" },
      { id: "com-4", label: "Neural AI Inference (INT4)", page: "compute", badge: "AI", badgeType: "ia", keywords: "llm slm local inference neural models int4" },
      { id: "com-5", label: "Vectorize (HNSW Embeddings)", page: "compute", keywords: "vectors embeddings semantic search index vectorize" },
      { id: "com-6", label: "Async Queues", page: "compute", keywords: "queues async messages buffering" },
      { id: "com-7", label: "Hyperdrive (SQL Acceleration)", page: "compute", keywords: "sql pool hyperdrive latency database cache" }
    ]
  },
  {
    id: "grp-infrastructure",
    name: "Infrastructure (CAFM)",
    icon: Server,
    items: [
      { id: "cmms-preventive", label: "Preventive Tour Scheduler", page: "infrastructure", badge: "Auto", badgeType: "ia", keywords: "preventive tour scheduler gmao tours tournees maintenance heures compteurs planificateur" },
      { id: "cmms-mobile", label: "Mobile Field Tech (GMAO)", page: "infrastructure", badge: "App", badgeType: "ia", keywords: "mobile technician field gmao ots scan qr barcode orders parts" },
      { id: "inf-floorplan", label: "2D Server Room Plan", page: "infrastructure", badge: "2D SVG", badgeType: "svg", keywords: "server room racks bays plan svg floorplan" },
      { id: "inf-geo", label: "Global Site Map", page: "infrastructure", keywords: "points presence geolocation pop sites" },
      { id: "inf-1", label: "Edge Nodes & X1 Racks", page: "infrastructure", keywords: "racks edge nodes physical servers hardware" },
      { id: "inf-2", label: "IoT Sensors & Metrics", page: "infrastructure", keywords: "temperature humidity iot probes telemetry sensors" },
      { id: "inf-stream", label: "Event Stream Ingestion", page: "infrastructure", keywords: "event streaming pipeline ingestion" },
      { id: "cmms-inventory", label: "Spare Parts & Stock (GMAO)", page: "infrastructure", badge: "Stock", badgeType: "live", keywords: "stock inventory spare parts warehouse sku pieces rechange logistique" },
      { id: "cmms-hierarchy", label: "Asset Hierarchy & Fiche de Vie", page: "infrastructure", badge: "Tree", badgeType: "default", keywords: "asset hierarchy tree topology arborescence equipment sheet lifecycle" },
      { id: "cmms-kpi", label: "Reliability KPIs (MTBF / MTTR)", page: "infrastructure", badge: "KPI", badgeType: "live", keywords: "mtbf mttr reliability kpis availability tco gmao cmms performance" },
      { id: "inf-3", label: "Work Orders (CMMS)", page: "infrastructure", keywords: "work orders interventions maintenance tickets gmao" },
      { id: "inf-4", label: "Hardware Assets & PUE", page: "infrastructure", keywords: "pue energy efficiency hardware inventory assets" },
      { id: "inf-5", label: "Datacenter Ops & HVAC", page: "infrastructure", keywords: "cooling hvac air conditioning energy ops" },
      { id: "inf-6", label: "AI Predictive Maintenance", page: "infrastructure", badge: "AI", badgeType: "ia", keywords: "ai predictive failures anomaly detection" }
    ]
  },
  {
    id: "grp-network",
    name: "Anycast Network & Routing",
    icon: Globe,
    items: [
      { id: "net-1", label: "Global Anycast & DNS Zone", page: "network", keywords: "dns records a aaaa cname anycast route" },
      { id: "net-redirects", label: "URL Redirects & Mappings", page: "network", keywords: "redirects urls 301 302 canonical lacaza" },
      { id: "net-2", label: "Geo-DNS Routing & Latency", page: "network", keywords: "geographic routing geoip latency" },
      { id: "net-3", label: "Load Balancing & Failover", page: "network", keywords: "load balancing failover traffic distribution" },
      { id: "net-4", label: "Edge Cache Rules & TTL", page: "network", keywords: "caching purge ttl edge cache rules" },
      { id: "net-5", label: "Hierarchical Tiered Cache", page: "network", keywords: "hierarchical tiered cache backbone" },
      { id: "net-6", label: "Argo Smart Routing", page: "network", keywords: "argo smart routing transit network highway" },
      { id: "net-7", label: "Spectrum L4 TCP/UDP Proxy", page: "network", keywords: "spectrum layer 4 proxy gaming ssh raw tcp udp" },
      { id: "net-8", label: "Domains & Strict SSL", page: "network", keywords: "tls ssl certificates https strict hsts domains" }
    ]
  },
  {
    id: "grp-security",
    name: "Cybersecurity & WAF",
    icon: Shield,
    items: [
      { id: "sec-1", label: "WAF & DDoS Events", page: "security", badge: "Live", badgeType: "live", keywords: "waf ddos attacks blocks security logs" },
      { id: "sec-2", label: "Custom Firewall Rules", page: "security", keywords: "firewall expressions ip rules filtering" },
      { id: "sec-3", label: "Bot Management & Mitigation", page: "security", keywords: "bots scrapers captcha mitigation" },
      { id: "sec-4", label: "Layer 7 DDoS Protection", page: "security", keywords: "ddos syn flood layer 7 volumetric protection" },
      { id: "sec-5", label: "Rate Limiting & Quotas", page: "security", keywords: "rate limit throttling quotas" },
      { id: "sec-6", label: "Page Shield & Integrity", page: "security", keywords: "page shield csp scripts integrity" },
      { id: "sec-7", label: "API Shield & JSON Schemas", page: "security", keywords: "api shield rest graphql json validation" },
      { id: "sec-8", label: "SOC 2 & ISO 27001 Audit", page: "security", keywords: "security score posture vulnerabilities audit soc2 iso" }
    ]
  },
  {
    id: "grp-uem",
    name: "UEM Endpoint Management",
    icon: Smartphone,
    items: [
      { id: "uem-cockpit", label: "UEM Cockpit — Terminaux Entreprise M", page: "uem", badge: "UEM", badgeType: "live", keywords: "uem endpoint management terminaux pc mac linux agent deploy" },
      { id: "uem-commands", label: "Commandes à distance", page: "uem", keywords: "usb bluetooth reboot shutdown install patch deploy commands uem" },
      { id: "uem-alerts", label: "Alertes DLP & Conformité", page: "uem", badge: "DLP", badgeType: "ia", keywords: "dlp data loss prevention non compliant software alert security" },
      { id: "uem-policies", label: "Politiques de sécurité", page: "uem", keywords: "policy security usb bluetooth firewall blacklist apps uem" },
      { id: "uem-deploy", label: "Déploiement d'applications", page: "uem", keywords: "deploy patch software install msi update endpoint" },
      { id: "uem-comparison", label: "Comparatif ManageEngine vs SENSORIUM", page: "comparison", badge: "VS", badgeType: "ia", keywords: "comparatif benchmark manageengine vs sensorium uem souverainete dora pas" }
    ]
  },
  {
    id: "grp-zerotrust",
    name: "Zero Trust & Access (ZTNA)",
    icon: Lock,
    items: [
      { id: "zt-1", label: "ZTNA Access Policies", page: "zerotrust", keywords: "zero trust policies mfa posture access" },
      { id: "zt-2", label: "Identity Providers (IdP)", page: "zerotrust", keywords: "saml oidc google okta idp identity" },
      { id: "zt-3", label: "Secure Web Gateway", page: "zerotrust", keywords: "gateway web filtering dns dnssec" },
      { id: "zt-4", label: "Digital Experience (DEX)", page: "zerotrust", keywords: "dex user performance agent telemetry" },
      { id: "zt-5", label: "Remote Browser Isolation (RBI)", page: "zerotrust", keywords: "remote browser isolation secure navigation" }
    ]
  },
  {
    id: "grp-storage",
    name: "Storage & Data",
    icon: Database,
    items: [
      { id: "db-1", label: "R2 Object Storage (S3)", page: "storage", keywords: "r2 s3 buckets file storage blobs" },
      { id: "db-2", label: "D1 Distributed SQL Database", page: "storage", keywords: "d1 sql sqlite distributed edge database" },
      { id: "db-3", label: "Image Optimization", page: "storage", keywords: "images resizing webp avif media optimization" },
      { id: "db-4", label: "Video Stream & Cameras", page: "storage", keywords: "video streaming hls surveillance stream" }
    ]
  },
  {
    id: "grp-telemetry",
    name: "Real-Time Streams (Kafka)",
    icon: Activity,
    items: [
      { id: "tel-realtime", label: "🔴 Télémétrie Temps Réel (BACnet/MQTT)", page: "realtime", badge: "LIVE", badgeType: "live", keywords: "telemetry realtime bacnet mqtt modbus opcua iaq cvc electrical water sensors live" },
      { id: "tel-1", label: "Kafka Topics Monitoring", page: "telemetry", badge: "Kafka", badgeType: "stream", keywords: "kafka topics partitions offset stream" },
      { id: "tel-2", label: "Producers & Consumers", page: "telemetry", keywords: "producers consumers lag throughput" },
      { id: "tel-3", label: "Avro Schemas & Ingestion", page: "telemetry", keywords: "avro json schemas serialization broker" }
    ]
  },
  {
    id: "grp-workspace",
    name: "Collaborative Workspace",
    icon: Users,
    items: [
      { id: "ws-1", label: "Workspace Collaborative Hub", page: "workspace", keywords: "hub collaboration team suite" },
      { id: "ws-ide", label: "🤖 Studio d'Artefacts (IDE IA)", page: "ai-studio", badge: "Studio", badgeType: "ia", keywords: "ai documents code studio ide artifacts split-screen" },
      { id: "ws-2", label: "Gmail & Communications", page: "workspace", keywords: "email gmail alerts messages" },
      { id: "ws-3", label: "Calendar & On-Call Schedule", page: "workspace", keywords: "schedule on call calendar shifts appointments" },
      { id: "ws-4", label: "Meet Video Conferences", page: "workspace", keywords: "meet video conference calls crisis" },
      { id: "ws-5", label: "Drive Docs & Sheets", page: "workspace", keywords: "sheets docs drive tabular reports" }
    ]
  },
  {
    id: "grp-resilience",
    name: "Infrastructure & Digital Resilience",
    icon: Shield,
    items: [
      { id: "res-dora", label: "DORA Compliance Dashboard", page: "resilience", badge: "DORA", badgeType: "fips", keywords: "dora compliance resilience ue 2022 2554 piliers articles audit pas icdc" },
      { id: "res-dns", label: "Flotte DNS Souveraine (1 571)", page: "resilience", badge: "DNS", badgeType: "live", keywords: "dns domaines fleet 1571 anycast dnssec ssl icdc cdc 25ml148 souverain" },
      { id: "res-incidents", label: "Incidents P1 / P2 DORA", page: "resilience", keywords: "incidents p1 p2 dora acpr anssi escalade notification classification" },
      { id: "res-psr", label: "Export PSR RFC 1035 (BIND)", page: "resilience", badge: "PSR", badgeType: "default", keywords: "psr plan reversibilite rfc 1035 bind zone export souverain migration" }
    ]
  },
  {
    id: "grp-strategy",
    name: "Governance & Strategy",
    icon: Target,
    items: [
      { id: "strat-compliance", label: "Registre de Conformité Souverain", page: "compliance", badge: "Sync", badgeType: "live", keywords: "registre conformite iso permis assurances sovereign sync certifs fleet" },
      { id: "strat-1", label: "Strategic Objectives (OKRs)", page: "strategy", keywords: "okr kpi tracking strategic vision performance" },
      { id: "strat-2", label: "SENSORIUM Brand Identity", page: "brand-vision", keywords: "brand vision guidelines identity logo presskit" },
      { id: "ad-campaigns", label: "Campaigns & Visibility", page: "ad-campaigns", keywords: "campaigns billboard communication ads" }
    ]
  },
  {
    id: "grp-robotics",
    name: "Autonomous Robotics & Drones",
    icon: Bot,
    items: [
      { id: "rob-fleet", label: "Flotte Robots Mobiles (AMR / AGV)", page: "robotics", badge: "AMR", badgeType: "live", keywords: "amr agv autonomous mobile robots fleet lidar nav path obstacle obstacle slam" },
      { id: "rob-drones", label: "Drones d'Inspection Thermique & Ronde", page: "robotics", badge: "Drone", badgeType: "ia", keywords: "drone thermal inspection patrol uav aerial surveillance rondes" },
      { id: "rob-dock", label: "Stations de Recharge & Docks Inductifs", page: "robotics", badge: "BESS", badgeType: "default", keywords: "dock recharge inductive wireless battery charging station" },
      { id: "rob-estop", label: "Sécurité Homme-Machine (E-Stop ISO 13849)", page: "robotics", badge: "Safety", badgeType: "fips", keywords: "estop safety emergency stop human machine collaborative iso arret" }
    ]
  },
  {
    id: "grp-mes-industry",
    name: "Industrie 4.0 & Lignes MES",
    icon: Factory,
    items: [
      { id: "inf-mes", label: "Lignes de Production MES (Cadence OEE)", page: "infrastructure", badge: "MES", badgeType: "live", keywords: "mes manufacturing execution system oee trs production lines cadence ateliers" },
      { id: "inf-schedule", label: "Planning de Maintenance Usine (Gantt)", page: "infrastructure", badge: "Gantt", badgeType: "default", keywords: "maintenance schedule mes gantt planning arrets usine interventions" },
      { id: "cmms-kpi-ot", label: "Indicateurs MTBF / MTTR & TCO", page: "infrastructure", badge: "MTBF", badgeType: "live", keywords: "mtbf mttr tco reliability machine availability disponibilite pannes" },
      { id: "inf-maps-floorplan", label: "Implantation Usine Google Maps 2D", page: "infrastructure", badge: "Maps", badgeType: "svg", keywords: "google maps building floorplan cadastre usine campus batiments" }
    ]
  },
  {
    id: "grp-smart-energy",
    name: "Smart Grid & Net-Zero BESS",
    icon: BatteryCharging,
    items: [
      { id: "energy-bess", label: "Systèmes BESS & Batteries Mégawatts", page: "esg-carbon", badge: "BESS", badgeType: "live", keywords: "bess battery storage megawatt grid power backup stockage batterie" },
      { id: "energy-pue", label: "Calculateur PUE & Effacement Électrique", page: "esg-carbon", badge: "PUE 1.12", badgeType: "ia", keywords: "pue energy efficiency datacenter demand response effacement delestage" },
      { id: "energy-csrd", label: "Bilan Carbone Scopes 1-2-3 (CSRD)", page: "esg-carbon", badge: "CSRD", badgeType: "fips", keywords: "csrd carbon accounting ghg protocol scope 1 2 3 esg emissions ges" }
    ]
  },
  {
    id: "grp-ot-cyber",
    name: "Cybersécurité Industrielle (OT/IT)",
    icon: ShieldAlert,
    items: [
      { id: "ot-ids", label: "Sonde IDS Protocoles (Modbus / BACnet / OPC)", page: "security", badge: "OT-DPI", badgeType: "live", keywords: "ot ids modbus bacnet opcua deep packet inspection industrial cyber automates" },
      { id: "ot-killswitch", label: "Air-Gap Kill Switch d'Urgence OT", page: "security", badge: "Air-Gap", badgeType: "fips", keywords: "air gap kill switch emergency isolate scada plc isolement reseau" },
      { id: "ot-segment", label: "Micro-Segmentation Automates (IEC 62443)", page: "zerotrust", badge: "IEC 62443", badgeType: "fips", keywords: "purdue model segmentation zone conduit plc automation zonage" }
    ]
  },
  {
    id: "grp-integrations",
    name: "Connecteurs ERP & Bus Industriel",
    icon: Workflow,
    items: [
      { id: "int-sap", label: "Passerelle SAP S/4HANA & BAPI Direct", page: "settings", badge: "SAP ERP", badgeType: "live", keywords: "sap erp s4hana bapi rfc idoc integration enterprise connecteur" },
      { id: "int-oracle", label: "Passerelle Oracle Database & Cloud OCI", page: "settings", badge: "Oracle Bridge", badgeType: "default", keywords: "oracle erp oci db database bridge connector passerelle" },
      { id: "int-scada", label: "Passerelle Schneider & Siemens Desigo", page: "settings", badge: "SCADA", badgeType: "live", keywords: "schneider ecostruxure siemens desigo scada bms gateway automate" },
      { id: "int-mqtt", label: "Bus MQTT Sparkplug B & OPC-UA (100k msg/s)", page: "telemetry", badge: "Sparkplug", badgeType: "stream", keywords: "mqtt sparkplug b opc ua high speed broker stream ingestion" }
    ]
  },
  {
    id: "grp-settings",
    name: "Administration & IAM",
    icon: Settings,
    items: [
      { id: "iam-admin", label: "🔐 IAM & RBAC Multi-Tenant", page: "iam", badge: "Enterprise", badgeType: "live", keywords: "iam rbac roles permissions tenants sso saml azure ad enterprise auth authentication" },
      { id: "pricing-plans", label: "Plans & Pricing (Lite/Pro)", page: "pricing", badge: "Pro", badgeType: "ia", keywords: "pricing plans subscriptions paypal billing lite pro" },
      { id: "set-1", label: "Billing & PayPal Gateway", page: "settings", badge: "PayPal", badgeType: "paypal", keywords: "billing paypal cards subscriptions payments" },
      { id: "set-2", label: "Roles & RBAC Management", page: "settings", keywords: "rbac roles permissions authorizations members" },
      { id: "set-google", label: "Google SSO Authentication", page: "settings", keywords: "google sso auth oauth2 login signin" },
      { id: "set-3", label: "Audit Logs (FIPS 140-3)", page: "settings", badge: "FIPS", badgeType: "fips", keywords: "audit logs traceability security fips compliance" },
      { id: "set-4", label: "API Tokens & Service Keys", page: "settings", keywords: "api tokens keys service authentication" },
      { id: "set-5", label: "Alerts & Notification Channels", page: "settings", keywords: "alerts notifications webhook sms email" },
      { id: "set-6", label: "Global Tenant Settings", page: "settings", keywords: "config parameters general settings configuration" }
    ]
  }
];

export default function DashboardLayout(props: any) {
  const { 
    children, 
    activeItemId, 
    setActiveItemId, 
    activePage, 
    setActivePage, 
    isDark = true, 
    toggleTheme, 
    mode = "system", 
    state, 
    user,
    isMockMode = false,
    onToggleMockMode,
    onReturnToPortal,
    onSignIn,
    simulateTrafficSpike,
    simulateSecurityIncident,
    simulateNodeAlert,
    resetMockData,
    isOnline = true,
    simulatedOffline = false,
    onToggleSimulatedOffline
  } = props;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isQuickSetupOpen, setIsQuickSetupOpen] = useState(false);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sensorium_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [isNavExportOpen, setIsNavExportOpen] = useState(false);
  const [isEnterpriseLoginOpen, setIsEnterpriseLoginOpen] = useState(false);
  const [circuitAlert, setCircuitAlert] = useState<string | null>(null);
  const { session: rbacSession, currentUser, currentTenant } = useRbac();
  const initials = currentUser?.name?.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2) || 'AD';

  useEffect(() => {
    const handleCircuitAlert = (e: any) => {
      setCircuitAlert(e.detail?.message || "⚡ Mode secours activé — Analyse déterministe SRE en service");
    };
    window.addEventListener("sensorium:circuit_alert", handleCircuitAlert);
    return () => window.removeEventListener("sensorium:circuit_alert", handleCircuitAlert);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setIsSidebarCollapsed(prev => {
          const next = !prev;
          try {
            localStorage.setItem("sensorium_sidebar_collapsed", String(next));
          } catch {}
          return next;
        });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem("sensorium_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };
  const { language, toggleLanguage, setLanguage } = useLanguage();
  const t = translations[language] || translations.en;

  const getGroupName = (groupId: string, fallback: string): string => {
    switch (groupId) {
      case "grp-overview": return t.sidebar.overview;
      case "grp-compute": return t.sidebar.siliconCompute;
      case "grp-infrastructure": return t.sidebar.infrastructure;
      case "grp-network": return t.sidebar.network;
      case "grp-security": return t.sidebar.security;
      case "grp-uem": return "UEM Endpoints";
      case "grp-zerotrust": return t.sidebar.zeroTrust;
      case "grp-storage": return t.sidebar.storage;
      case "grp-telemetry": return t.sidebar.telemetry;
      case "grp-workspace": return t.sidebar.workspace;
      case "grp-strategy": return t.sidebar.strategy;
      case "grp-settings": return t.sidebar.settings;
      default: return fallback;
    }
  };

  const toggleGroupCollapse = (groupId: string) => {
    setCollapsedGroups(prev => ({
      ...prev,
      [groupId]: !prev[groupId]
    }));
  };

  const expandAllGroups = () => setCollapsedGroups({});
  const collapseAllGroups = () => {
    const allCollapsed: Record<string, boolean> = {};
    SENSORIUM_SERVICE_SUITE.forEach(g => { allCollapsed[g.id] = true; });
    setCollapsedGroups(allCollapsed);
  };

  // Filtered Services based on Quick Search
  const filteredStructure = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SENSORIUM_SERVICE_SUITE;

    return SENSORIUM_SERVICE_SUITE.map(group => {
      const groupMatches = group.name.toLowerCase().includes(q);
      const filteredItems = group.items.filter(item => 
        item.label.toLowerCase().includes(q) || 
        item.page.toLowerCase().includes(q) ||
        (item.keywords && item.keywords.toLowerCase().includes(q))
      );

      if (groupMatches || filteredItems.length > 0) {
        return {
          ...group,
          items: groupMatches ? group.items : filteredItems
        };
      }
      return null;
    }).filter(Boolean) as SidebarServiceGroup[];
  }, [searchQuery]);

  const totalServicesCount = useMemo(() => {
    return SENSORIUM_SERVICE_SUITE.reduce((acc, g) => acc + g.items.length, 0);
  }, []);

  const getBadgeClass = (type?: string) => {
    switch (type) {
      case "live":
        return "bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/30 font-medium";
      case "ia":
      case "stream":
      case "paypal":
      case "fips":
        return "bg-orange-500/10 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25 dark:border-orange-500/30 font-medium";
      default:
        return "bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-neutral-400 border border-slate-200/80 dark:border-white/[0.07]";
    }
  };

  const handleSelectService = (page: string, itemId: string) => {
    if ((page === "portal" || itemId === "spider-portal") && onReturnToPortal) {
      onReturnToPortal();
      setMobileMenuOpen(false);
      return;
    }
    setActiveItemId(itemId);
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#E7E9ED] dark:bg-[#07090E] text-slate-900 dark:text-slate-100 font-sans selection:bg-[#E5FA52]/20 relative overflow-x-hidden flex flex-col transition-colors duration-300">
      
      {/* Background Ambient Flagship Glow with Soft Easing */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute top-[-10%] left-[20%] w-[300px] sm:w-[600px] h-[300px] sm:h-[600px] rounded-full bg-[#E5FA52]/[0.015] blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[10%] w-[250px] sm:w-[500px] h-[250px] sm:h-[500px] rounded-full bg-cyan-600/[0.02] blur-[140px]" />
      </div>

      {/* Sovereign Master Header (4-Zone Executive Conductor Console) */}
      <MasterHeader 
        onOpenMenu={() => setMobileMenuOpen(true)}
        onOpenEnterpriseLogin={() => setIsEnterpriseLoginOpen(true)}
      />

      {/* Circuit Breaker Fallback Mode SRE Toast Banner */}
      {circuitAlert && (
        <div className="bg-rose-500/20 border-b border-rose-500/40 text-rose-300 px-4 py-2 text-xs sm:text-sm flex items-center justify-between gap-3 shadow-md z-40 backdrop-blur-md animate-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-2.5 max-w-4xl mx-auto">
            <Zap className="w-4 h-4 text-amber-400 flex-shrink-0 animate-pulse" />
            <span className="font-mono">
              <strong>Résilience IA :</strong> {circuitAlert}
            </span>
          </div>
          <button
            onClick={() => setCircuitAlert(null)}
            className="p-1 rounded hover:bg-rose-500/30 text-rose-300 hover:text-white transition-colors cursor-pointer"
            title="Masquer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Offline Mode PWA Notification Banner */}
      {!isOnline && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-200 px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-3 shadow-sm z-40">
          <div className="flex items-center gap-2.5 max-w-4xl mx-auto">
            <WifiOff className="w-4 h-4 text-amber-400 flex-shrink-0 animate-pulse" />
            <span>
              <strong>Offline Mode (Local PWA Cache):</strong> The application is currently operating without an Internet connection. Telemetry data is read and stored in the local cache; real-time cloud sync is temporarily paused.
            </span>
          </div>
          {onToggleSimulatedOffline && (
            <button
              onClick={onToggleSimulatedOffline}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-black font-semibold rounded-full text-xs shadow-xs transition-colors flex-shrink-0 cursor-pointer"
            >
              Reconnect
            </button>
          )}
        </div>
      )}

      {/* No mock banner in production mode */}

      {/* Main Layout Container (Encapsulated in macOS Floating Frame) */}
      <div className="flex flex-1 overflow-hidden h-[calc(100vh-100px)] relative z-10 p-1 sm:p-2 gap-2.5">
        
        {/* BEGIN: Extreme Left Primary Icon Dock (Black Capsule Dock) */}
        <aside className="w-16 hidden lg:flex flex-col justify-between items-center py-1 gap-2 overflow-x-hidden overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex-shrink-0 z-30" data-purpose="primary-icon-dock">
          {/* Top Dock Capsule */}
          <div className="w-12 bg-[#1C1E22] rounded-full py-3 flex flex-col items-center gap-2.5 shadow-xl border border-white/15">
            {/* SENSORIUM Brand Button */}
            <button
              type="button"
              onClick={() => handleSelectService("overview", "ov-general")}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-all group relative border border-white/10"
              title="SENSORIUM Overview"
            >
              <span className="font-bold text-sm tracking-tighter">S</span>
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                SENSORIUM Home
              </div>
            </button>

            {/* Toggle Secondary Sidebar (Collapse all the way / Expand) */}
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                isSidebarCollapsed
                  ? "bg-[#E5FA52]/15 text-[#E5FA52] hover:bg-[#E5FA52]/25 border border-[#E5FA52]/40 shadow-[0_0_12px_rgba(229,250,82,0.2)]"
                  : "bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white border border-white/10"
              }`}
              title={isSidebarCollapsed ? "Déplier la barre latérale (128 services) [⌘B]" : "Réduire la barre latérale jusqu'au bout [⌘B]"}
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="w-5 h-5 stroke-[1.8]" />
              ) : (
                <PanelLeftClose className="w-5 h-5 stroke-[1.8]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                {isSidebarCollapsed ? "Déplier le menu (128 services) [⌘B]" : "Réduire le menu [⌘B]"}
              </div>
            </button>

            <div className="w-6 h-px bg-white/10 my-0.5" />

            {/* Overview / General */}
            <button
              type="button"
              onClick={() => handleSelectService("overview", "ov-general")}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                activePage === "overview" && activeItemId === "ov-general"
                  ? "bg-white/20 text-[#E5FA52] shadow-[0_0_12px_rgba(229,250,82,0.25)] border border-[#E5FA52]/40"
                  : "hover:bg-white/10 text-slate-200 hover:text-white"
              }`}
              title="Vue Globale ERP"
            >
              <LayoutGrid className="w-5 h-5 stroke-[1.8]" />
              {activePage === "overview" && activeItemId === "ov-general" && (
                <span className="absolute -left-1.5 top-2.5 w-1.5 h-4 rounded-full bg-[#E5FA52] shadow-[0_0_6px_#E5FA52]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                Vue Globale ERP
              </div>
            </button>

            {/* 36 AI Agents Orbit */}
            <button
              type="button"
              onClick={() => handleSelectService("agent-orbit", "ov-agent-orbit")}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                activePage === "agent-orbit" || activeItemId === "ov-agent-orbit"
                  ? "bg-white/20 text-[#E5FA52] shadow-[0_0_12px_rgba(229,250,82,0.25)] border border-[#E5FA52]/40"
                  : "hover:bg-white/10 text-purple-300 hover:text-white"
              }`}
              title="36 Agents IA Orbit"
            >
              <Orbit className="w-5 h-5 stroke-[1.8]" />
              {(activePage === "agent-orbit" || activeItemId === "ov-agent-orbit") && (
                <span className="absolute -left-1.5 top-2.5 w-1.5 h-4 rounded-full bg-[#E5FA52] shadow-[0_0_6px_#E5FA52]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                36 Agents IA Orbit
              </div>
            </button>

            {/* Digital Twin & Cockpit */}
            <button
              type="button"
              onClick={() => handleSelectService("cockpit", "spider-cockpit")}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                activePage === "cockpit"
                  ? "bg-white/20 text-[#E5FA52] shadow-[0_0_12px_rgba(229,250,82,0.25)] border border-[#E5FA52]/40"
                  : "hover:bg-white/10 text-cyan-300 hover:text-white"
              }`}
              title="Jumeau Numérique 3D Cockpit"
            >
              <Compass className="w-5 h-5 stroke-[1.8]" />
              {activePage === "cockpit" && (
                <span className="absolute -left-1.5 top-2.5 w-1.5 h-4 rounded-full bg-[#E5FA52] shadow-[0_0_6px_#E5FA52]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                Jumeau Numérique 3D Cockpit
              </div>
            </button>

            {/* Zero-Trust Security */}
            <button
              type="button"
              onClick={() => handleSelectService("zerotrust", "zt-1")}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                activePage === "zerotrust" || activePage === "security"
                  ? "bg-white/20 text-[#E5FA52] shadow-[0_0_12px_rgba(229,250,82,0.25)] border border-[#E5FA52]/40"
                  : "hover:bg-white/10 text-emerald-300 hover:text-white"
              }`}
              title="Cybersécurité & Zero Trust"
            >
              <Shield className="w-5 h-5 stroke-[1.8]" />
              {(activePage === "zerotrust" || activePage === "security") && (
                <span className="absolute -left-1.5 top-2.5 w-1.5 h-4 rounded-full bg-[#E5FA52] shadow-[0_0_6px_#E5FA52]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                Cybersécurité & Zero Trust
              </div>
            </button>

            {/* Télémétrie Live */}
            <button
              type="button"
              onClick={() => handleSelectService("telemetry", "tel-1")}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                activePage === "telemetry"
                  ? "bg-white/20 text-[#E5FA52] shadow-[0_0_12px_rgba(229,250,82,0.25)] border border-[#E5FA52]/40"
                  : "hover:bg-white/10 text-amber-300 hover:text-white"
              }`}
              title="Télémétrie Kafka Live"
            >
              <Zap className="w-5 h-5 stroke-[1.8]" />
              {activePage === "telemetry" && (
                <span className="absolute -left-1.5 top-2.5 w-1.5 h-4 rounded-full bg-[#E5FA52] shadow-[0_0_6px_#E5FA52]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                Télémétrie Kafka Live
              </div>
            </button>

            {/* Administration / IAM */}
            <button
              type="button"
              onClick={() => handleSelectService("iam", "iam-admin")}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all relative group ${
                activePage === "iam" || activePage === "settings"
                  ? "bg-white/20 text-[#E5FA52] shadow-[0_0_12px_rgba(229,250,82,0.25)] border border-[#E5FA52]/40"
                  : "hover:bg-white/10 text-slate-200 hover:text-white"
              }`}
              title="Paramètres & Administration"
            >
              <Settings className="w-5 h-5 stroke-[1.8]" />
              {(activePage === "iam" || activePage === "settings") && (
                <span className="absolute -left-1.5 top-2.5 w-1.5 h-4 rounded-full bg-[#E5FA52] shadow-[0_0_6px_#E5FA52]" />
              )}
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                Paramètres & Administration
              </div>
            </button>
          </div>

          {/* Bottom Vertical Telemetry, Pass & Quota Stack + Sovereign Logo */}
          <div className="mt-auto flex flex-col items-center gap-1.5 w-full shrink-0">
            <ErpTelemetryStack orientation="vertical" />

            <button
              type="button"
              onClick={onReturnToPortal}
              className="w-9 h-9 rounded-full bg-[#1C1E22] text-white flex items-center justify-center shadow-lg border border-white/15 hover:bg-[#252830] hover:border-white/30 transition font-bold text-[10px] relative group shrink-0"
              title="Portail Public SENSORIUM"
            >
              FN
              <div className="absolute left-full ml-3 px-2.5 py-1 bg-[#181A1F] text-white text-[11px] font-medium rounded-lg shadow-xl border border-white/15 whitespace-nowrap z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity">
                Portail Public SENSORIUM
              </div>
            </button>
          </div>
        </aside>
        {/* END: Extreme Left Primary Icon Dock */}

        {/* BEGIN: Secondary Sidebar (Tactile 128 Services Suite) */}
        <aside className={`flex-shrink-0 bg-[#F2F4F7]/95 dark:bg-[#13161C] rounded-[26px] border border-slate-200/80 dark:border-white/[0.06] shadow-sm flex flex-col justify-between hidden lg:flex transition-all duration-300 ease-in-out overflow-hidden ${isSidebarCollapsed ? "w-0 opacity-0 p-0 border-0 pointer-events-none -ml-2.5" : "w-64 xl:w-72 opacity-100"}`}>
          {/* Workspace Header & Search Input */}
          <div className="p-3 border-b border-slate-200/70 dark:border-white/[0.06] space-y-2.5">
            {/* Active Workspace Capsule */}
            <div className="flex items-center justify-between p-1.5 bg-white dark:bg-[#181A1F] rounded-2xl border border-slate-200/70 dark:border-white/[0.06] shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-[#111317] flex items-center justify-center text-xs font-bold shrink-0">
                  S
                </div>
                <div className="leading-tight min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{currentTenant?.name ?? 'SENSORIUM'}</div>
                  <div className="text-[10px] text-[#8E929C] truncate">Core workspace</div>
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[#8E929C] shrink-0" />
            </div>

            {/* Search Bar with ⌘K */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#8E929C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search services..."
                  className="w-full bg-slate-100 dark:bg-white/[0.04] text-xs rounded-xl pl-8 pr-7 py-1.5 border border-slate-200/60 dark:border-transparent focus:border-slate-300 dark:focus:border-white/20 focus:bg-white dark:focus:bg-[#181A1F] placeholder-[#8E929C] text-slate-900 dark:text-white outline-none transition-all"
                />
                {searchQuery ? (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E929C] hover:text-slate-900 dark:hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                ) : (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#8E929C] font-mono">⌘K</span>
                )}
              </div>
              <button
                onClick={toggleSidebarCollapse}
                className="p-1.5 rounded-xl text-[#8E929C] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.06] transition-colors shrink-0"
                title="Réduire la barre latérale"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-[10px] text-[#8E929C] font-mono px-1">
              <span>{filteredStructure.reduce((a, b) => a + b.items.length, 0)} {t.header.availableServices}</span>
              <div className="flex items-center gap-2">
                <button 
                  onClick={expandAllGroups}
                  className="hover:text-white cursor-pointer"
                  title={t.header.expandAll}
                >
                  {t.header.expandAll}
                </button>
                <span>•</span>
                <button 
                  onClick={collapseAllGroups}
                  className="hover:text-white cursor-pointer"
                  title={t.header.collapseAll}
                >
                  {t.header.collapseAll}
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Services Tree */}
          <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3 custom-scrollbar">
            {filteredStructure.map((group) => {
              const isCollapsed = collapsedGroups[group.id] && !searchQuery;
              const hasActiveItem = group.items.some(item => activeItemId === item.id);

              return (
                <div key={group.id} className="space-y-1">
                  
                  {/* Category Header */}
                  <button
                    onClick={() => toggleGroupCollapse(group.id)}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-xl text-[11px] font-semibold text-slate-200 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`p-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                        hasActiveItem 
                          ? "bg-[#E5FA52]/15 text-[#E5FA52] border-[#E5FA52]/40 shadow-[0_0_8px_rgba(229,250,82,0.2)]" 
                          : "bg-white/[0.06] text-slate-200 border-white/[0.08] group-hover:bg-white/[0.12] group-hover:text-white"
                      }`}>
                        <group.icon className="w-4 h-4 stroke-[1.8]" />
                      </div>
                      <span className="truncate uppercase tracking-wider text-[10px] font-mono">{getGroupName(group.id, group.name)}</span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-[#8E929C] group-hover:text-white">
                        {group.items.length}
                      </span>
                      {isCollapsed ? (
                        <ChevronRight className="w-3 h-3 text-[#8E929C]" />
                      ) : (
                        <ChevronDown className="w-3 h-3 text-[#8E929C]" />
                      )}
                    </div>
                  </button>

                  {/* Category Items */}
                  {!isCollapsed && (
                    <div className="space-y-0.5 pl-2 border-l border-white/[0.06] ml-2 mt-0.5">
                      {group.items.map(item => {
                        const isActive = activeItemId === item.id;
                        return (
                          <button
                            key={item.id}
                            onClick={() => handleSelectService(item.page, item.id)}
                            className={`w-full text-left px-2.5 py-1.5 text-xs rounded-xl transition-all flex items-center justify-between group cursor-pointer ${
                              isActive 
                                ? "bg-white dark:bg-[#202327] text-slate-900 dark:text-white font-medium border border-black/[0.04] dark:border-white/[0.08] shadow-xs" 
                                : "text-slate-600 dark:text-[#8E929C] hover:text-slate-900 dark:hover:text-white hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                            }`}
                          >
                            <span className="truncate text-[12px]">{item.label}</span>
                            
                            <div className="flex items-center gap-1.5 flex-shrink-0 ml-1.5">
                              {item.badge && (
                                <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded font-semibold ${getBadgeClass(item.badgeType)}`}>
                                  {item.badge}
                                </span>
                              )}
                              {isActive && (
                                <div className="w-1.5 h-1.5 rounded-full bg-[#E5FA52] shadow-[0_0_6px_rgba(229,250,82,0.6)]" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredStructure.length === 0 && (
              <div className="text-center py-8 px-4 text-[#8E929C] text-xs">
                <Search className="w-6 h-6 mx-auto mb-2 opacity-40" />
                <p>No service matching "{searchQuery}"</p>
                <button
                  onClick={() => setSearchQuery("")}
                  className="mt-2 text-[#E5FA52] hover:underline text-xs"
                >
                  Reset filter
                </button>
              </div>
            )}
          </div>

          {/* Profile Card at bottom */}
          <div className="p-3 border-t border-slate-200/70 dark:border-white/[0.06] bg-slate-50/80 dark:bg-[#101217] flex items-center justify-between">
            <div 
              onClick={() => setIsProfileModalOpen(true)}
              className="flex items-center gap-2 cursor-pointer group min-w-0"
            >
              <div className="w-7 h-7 rounded-full bg-slate-300 dark:bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-800 dark:text-white shrink-0">
                {initials}
              </div>
              <div className="leading-tight min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-[#E5FA52] transition-colors">{currentUser?.name ?? 'Admin User'}</div>
                <div className="text-[10px] text-[#8E929C] truncate">{currentUser?.role ?? 'SuperAdmin'}</div>
              </div>
            </div>
            <button
              onClick={() => setIsProfileModalOpen(true)}
              className="text-[#8E929C] hover:text-slate-900 dark:hover:text-white"
              title="Options"
            >
              ···
            </button>
          </div>
        </aside>
        {/* END: Secondary Sidebar */}

        {/* Mobile & Tablet Full Screen Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            {/* Backdrop */}
            <div 
              className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm transition-opacity" 
              onClick={() => setMobileMenuOpen(false)}
            />

            {/* Drawer Content */}
            <div className="relative w-5/6 max-w-md bg-white dark:bg-[#0c0c0e] border-r border-slate-200 dark:border-white/[0.08] h-full overflow-y-auto p-4 space-y-4 z-10 flex flex-col justify-between shadow-2xl transition-colors duration-300">
              <div className="space-y-4 flex-1 overflow-y-auto">
                
                {/* Header */}
                <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.07]">
                  <SensoriumLogo size="sm" badgeText="CONSOLE" />
                  <button 
                    onClick={() => setMobileMenuOpen(false)} 
                    className="p-2 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
                    aria-label="Close menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Mobile Search */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter services..."
                    className="w-full bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] rounded-lg pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 outline-none"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-neutral-400 p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Service Categories */}
                <div className="space-y-4">
                  {filteredStructure.map((group) => (
                    <div key={group.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400 px-2">
                        <div className="flex items-center gap-2">
                          <group.icon className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                          <span>{getGroupName(group.id, group.name)}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 dark:text-neutral-500 font-mono">({group.items.length})</span>
                      </div>

                      <div className="space-y-1 pl-1">
                        {group.items.map(item => {
                          const isActive = activeItemId === item.id;
                          return (
                            <button
                              key={item.id}
                              onClick={() => handleSelectService(item.page, item.id)}
                              className={`w-full text-left px-3 py-2 text-xs rounded-lg flex items-center justify-between min-h-[40px] transition-colors cursor-pointer ${
                                isActive 
                                  ? "bg-slate-900 text-white dark:bg-white dark:text-black font-semibold shadow-2xs" 
                                  : "text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-white"
                              }`}
                            >
                              <span className="truncate">{item.label}</span>
                              
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                {item.badge && (
                                  <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${isActive ? "bg-white/20 dark:bg-black/15 text-white dark:text-black" : getBadgeClass(item.badgeType)} font-semibold`}>
                                    {item.badge}
                                  </span>
                                )}
                                {isActive && (
                                  <ChevronRight className="w-4 h-4 text-current flex-shrink-0" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Drawer Footer Actions */}
              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.07] space-y-3">
                <ErpTelemetryStack
                  orientation="horizontal"
                  onAfterNavigate={() => setMobileMenuOpen(false)}
                />
                {onReturnToPortal && (
                  <button
                    onClick={() => {
                      onReturnToPortal();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full py-2.5 px-3 bg-slate-100 dark:bg-white/[0.04] hover:bg-slate-200 dark:hover:bg-white/[0.08] text-slate-700 dark:text-neutral-300 rounded-xl text-xs font-medium flex items-center justify-center gap-2 min-h-[44px] cursor-pointer transition-colors"
                  >
                    <Globe className="w-4 h-4 text-slate-400 dark:text-[#858585] group-hover:text-white" />
                    <span>Portail Public SENSORIUM</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Responsive Main Content Canvas Encapsulated in Tactile Surface */}
        <main className="flex-1 min-w-0 bg-white dark:bg-[#15171B] rounded-[28px] border border-slate-200/80 dark:border-white/[0.06] shadow-soft-card overflow-y-auto transition-colors duration-300 relative flex flex-col p-2.5 sm:p-4 text-slate-900 dark:text-slate-100">
          {children}
          <DashboardFooter />
        </main>
      </div>

      {/* Floating Quick Setup Action Pill */}
      <div className="fixed bottom-5 right-5 z-40">
        <button
          onClick={() => setIsQuickSetupOpen(true)}
          className="group px-3.5 sm:px-4 py-2.5 rounded-full bg-slate-900/90 text-white dark:bg-white/90 dark:text-black hover:bg-slate-900 dark:hover:bg-white border border-slate-700/50 dark:border-white/30 backdrop-blur-xl shadow-xl hover:shadow-2xl flex items-center gap-2.5 text-xs font-semibold transition-all cursor-pointer hover:scale-105 active:scale-95"
          title="Open quick telemetry setup"
        >
          <SlidersHorizontal className="w-4 h-4 text-slate-400 dark:text-[#858585] group-hover:text-white" />
          <span className="hidden xs:inline">Quick Setup</span>
          <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
        </button>
      </div>

      {/* Quick Setup Telemetry Drawer */}
      <QuickSetupDrawer
        isOpen={isQuickSetupOpen}
        onClose={() => setIsQuickSetupOpen(false)}
        isDark={isDark}
      />

      {/* Professional Subscription & Pricing Modal */}
      <SubscriptionPricingModal
        isOpen={isPricingModalOpen}
        onClose={() => setIsPricingModalOpen(false)}
        state={state}
        onUpgradeSuccess={(tier) => {
          if (state) state.subscriptionTier = tier;
        }}
        isDark={isDark}
      />

      {/* Enterprise SSO / RBAC Login Modal */}
      <EnterpriseLoginModal
        isOpen={isEnterpriseLoginOpen}
        onClose={() => setIsEnterpriseLoginOpen(false)}
        onSuccess={() => {
          setIsEnterpriseLoginOpen(false);
          setActivePage("iam" as any);
          setActiveItemId("iam-admin");
        }}
      />

      {/* User Profile Modal */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        onOpenPricing={() => setIsPricingModalOpen(true)}
        onOpenAuth={() => setIsEnterpriseLoginOpen(true)}
      />
    </div>
  );
}
