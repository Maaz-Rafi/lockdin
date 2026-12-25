import {
  Baby, Banknote, BookOpen, Box, Brain, Building2, Calculator, Calendar, Camera, Car, ChartColumn, ChartPie, Check, CircleQuestionMark,
  Clock, Coffee, Cog, Coins, Construction, CreditCard, Crown, Droplet, Eye, Factory, FileText, Flag, Flame, Gavel, Gem, Gift, Globe,
  GraduationCap, Handshake, Heart, HeartHandshake, HeartPulse, House, KeyRound, Landmark, Laptop, Leaf, Lightbulb, Link2, Lock, Map,
  MapPin, Mars, Megaphone, MessageCircle, Music, Network, Pencil, PiggyBank, Pizza, Plane, Puzzle, ReceiptText, Rocket, Scale, School,
  Search, Shield, ShoppingCart, Signature, Smartphone, Star, Store, Target, Trees, TreePine, TrendingDown, TrendingUp, TriangleAlert,
  Trophy, Truck, UserRound, UsersRound, Venus, Wallet, Warehouse, X, type LucideIcon,
} from 'lucide-react';

/** Line drawings Lockie can sketch. The names match SKETCH_NAMES in lib/tutor/icons.mjs. */
export const SKETCHES: Record<string, LucideIcon> = {
  person: UserRound, people: UsersRound, couple: HeartHandshake, baby: Baby, man: Mars, woman: Venus, crown: Crown, home: House,
  city: Building2, village: Trees, office: Building2, factory: Factory, shop: Store, bank: Landmark, court: Gavel, school: School,
  money: Banknote, coins: Coins, wallet: Wallet, card: CreditCard, bill: ReceiptText, piggybank: PiggyBank, growth: TrendingUp,
  decline: TrendingDown, pie: ChartPie, bars: ChartColumn, balance: Scale, calculator: Calculator, book: BookOpen, pencil: Pencil,
  document: FileText, contract: Signature, law: Gavel, globe: Globe, map: Map, pin: MapPin, clock: Clock, calendar: Calendar,
  phone: Smartphone, laptop: Laptop, cart: ShoppingCart, truck: Truck, box: Box, gear: Cog, idea: Lightbulb, target: Target, flag: Flag,
  heart: Heart, star: Star, warning: TriangleAlert, lock: Lock, key: KeyRound, handshake: Handshake, chat: MessageCircle,
  megaphone: Megaphone, food: Pizza, coffee: Coffee, gift: Gift, car: Car, plane: Plane, leaf: Leaf, tree: TreePine,
  graduation: GraduationCap, brain: Brain, eye: Eye, search: Search, trophy: Trophy, puzzle: Puzzle, link: Link2, network: Network,
  rocket: Rocket, fire: Flame, ring: Gem, camera: Camera, music: Music, water: Droplet, health: HeartPulse, shield: Shield,
  ladder: Construction, question: CircleQuestionMark, yes: Check, no: X, warehouse: Warehouse,
};
