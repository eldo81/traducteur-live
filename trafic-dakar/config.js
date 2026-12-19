// Configuration Trafic Dakar — partagée par l'app web (index.html) et les alertes (check.mjs).
// Adresses : texte libre ("Point E, Dakar, Sénégal") ou coordonnées "lat,lng" ("14.6953,-17.4614").
// Pour garder ton adresse exacte hors du dépôt : laisse un quartier ici et mets les coordonnées
// précises dans les secrets GitHub DOMICILE / TRAVAIL (alertes) et dans Réglages (app web).

export default {
  domicile: { nom: 'Domicile', adresse: 'Malika, Sénégal' },
  travail: { nom: 'Travail (Point E)', adresse: 'Point E, Dakar, Sénégal' },

  trajets: {
    matin: {
      libelle: 'Matin · Domicile → Travail',
      de: 'domicile',
      vers: 'travail',
      heureDepart: '06:00',
      dureeHabituelleMin: 44,        // ta durée "normale" (capture Google Maps : 44 min via A1)
      motCleHabituel: 'péage|A1',    // reconnaît l'itinéraire habituel dans la description Google
      viaHabituel: [],               // ou 2-3 points {lat,lng} : bouton ⭐ dans l'app pour les générer
    },
    soir: {
      libelle: 'Soir · Travail → Domicile',
      de: 'travail',
      vers: 'domicile',
      heureDepart: '18:00',
      dureeHabituelleMin: 44,
      motCleHabituel: 'péage|A1',
      viaHabituel: [],
    },
  },

  regles: {
    seuilRetardMin: 10,     // alerte si l'habituel dépasse la durée habituelle de 10 min ou plus
    seuilGainMin: 7,        // alerte si un autre itinéraire fait gagner 7 min ou plus
    kmSangMax: 1,           // alerte si ≥ 1 km de l'habituel est sous 25 km/h
    envoyerSiRAS: true,     // envoie aussi un message "RAS" quand tout est fluide
    strict: false,          // true = règle km/h brute partout (rues urbaines toujours rouges)
    longueurSegmentKm: 2,   // finesse de la mesure (1 segment ≈ 2 km, max 11 segments par trajet)
  },

  // Zone de surveillance : diamètre 50 km
  zone: { centre: { lat: 14.745, lng: -17.4 }, rayonKm: 25 },

  // Axes scannés en mode "Zone" (sens auto : vers Dakar le matin, sortie de Dakar le soir)
  axes: [
    { nom: "Autoroute à péage A1 (Patte d'Oie ↔ Diamniadio)", centre: "Patte d'Oie, Dakar, Sénégal", peripherie: 'Diamniadio, Sénégal' },
    { nom: 'Route nationale N1 (Colobane ↔ Rufisque)', centre: 'Colobane, Dakar, Sénégal', peripherie: 'Rufisque, Sénégal', eviterPeages: true },
    { nom: 'VDN (Fann ↔ Cambérène)', centre: 'Fann, Dakar, Sénégal', peripherie: 'Cambérène, Dakar, Sénégal', via: ['Voie de Dégagement Nord, Dakar, Sénégal'] },
    { nom: 'Corniche Ouest (Plateau ↔ Ngor)', centre: "Place de l'Indépendance, Dakar, Sénégal", peripherie: 'Ngor, Dakar, Sénégal', via: ['Corniche Ouest, Dakar, Sénégal'] },
    { nom: "Autoroute Seydina Limamou Laye (Patte d'Oie ↔ Guédiawaye)", centre: "Patte d'Oie, Dakar, Sénégal", peripherie: 'Guédiawaye, Sénégal' },
    { nom: 'Route des Niayes (Pikine ↔ Keur Massar)', centre: 'Pikine, Sénégal', peripherie: 'Keur Massar, Sénégal', eviterPeages: true },
    { nom: 'Point E ↔ Yoff (aéroport LSS)', centre: 'Point E, Dakar, Sénégal', peripherie: 'Yoff, Dakar, Sénégal' },
  ],
};
