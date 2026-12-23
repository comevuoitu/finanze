# Finanze: come usare l'app

L'app è a `https://comevuoitu.github.io/finanze/`.

Versione della guida: 2.11. Vale per l'app 2.11 e per lo script Google 2.4 (va bene anche la 2.2, se non usi i prezzi aggiornati ogni sera).

Questa guida è scritta per essere seguita da una persona oppure da un assistente AI che aiuta una persona. Ogni passaggio dice cosa fare, cosa si deve vedere alla fine e cosa fare se non succede. I nomi dei pulsanti sono scritti come compaiono sullo schermo, in italiano e, tra parentesi, in inglese, perché Google può mostrare l'una o l'altra lingua.

## In breve

Finanze è un'app per tenere sotto controllo i propri soldi in tre modi:

- **Movimenti:** entrate e uscite di tutti i giorni, con categoria, sottocategoria, conto, valuta e nota, come in Money Manager. Con statistiche per mese, anno e categoria.
- **Patrimonio e investimenti:** titoli (ETF e azioni) con quote e guadagni calcolati dagli acquisti, depositi vincolati con interessi netti, fondo pensione anno per anno, liquidità, ribilanciamento verso gli obiettivi e fondo di emergenza. I prezzi dei titoli possono aggiornarsi da soli.
- **Spese comuni:** gruppi per dividere le spese con altre persone, come Splitwise: chi ha pagato, come si divide, chi deve a chi. Si importano i gruppi da Splitwise e si può invitare una persona a vedere (o anche modificare) un solo gruppo.

È fatta di tre pezzi:

1. **L'app**: il sito `https://comevuoitu.github.io/finanze/`, che si installa sul telefono e sul computer. È uguale per tutti e non contiene nessun dato personale.
2. **Lo script Google** (`Code.gs`): un piccolo programma che ognuno mette nel **proprio** account Google. Fa da ponte tra l'app e il proprio Google Drive e prende i prezzi da Google Finance. È protetto da una **chiave segreta** scelta da te.
3. **I dati**: un file `dati.json` nella cartella **Finanze** del **tuo** Google Drive, un file per ogni gruppo di spese comuni nella cartella **Finanze/spese-comuni**, più un foglio Google di riepilogo che si aggiorna da solo.

Chi gestisce l'app non vede i tuoi dati: l'app gira nel tuo browser e parla solo con il tuo script. L'unica eccezione sono i cambi delle valute nelle spese comuni, che l'app chiede a un servizio pubblico gratuito (Frankfurter, con i cambi della Banca centrale europea): a quel servizio non arriva nessun dato tuo, solo la richiesta dei cambi del giorno. I tuoi dati stanno solo sul tuo Drive.

L'app fa calcoli indicativi per aiutarti a capire dove sono i tuoi soldi. Non è una consulenza finanziaria e non tiene conto di commissioni, tasse sulle vendite e arrotondamenti delle quote.

## Da dove partire

- **Ti hanno mandato un link di invito a un gruppo di spese comuni** e ti basta quello: non devi installare niente né preparare niente. Apri il link e segui "Se ti hanno invitato", più sotto.
- **Vuoi usare l'app per i tuoi soldi** (movimenti, patrimonio, i tuoi gruppi): segui i passi da 1 a 4, una volta sola. Poi puoi usare anche i link di invito che ricevi.

## Cosa ti serve

- Un account Google (Gmail va benissimo).
- Un computer con un browser, per i passi 1 e 2. Il telefono basta dal passo 3 in poi.
- Circa 10 minuti.

## Passo 1: crea lo script nel tuo account Google

1. Sul computer apri `https://script.google.com` ed entra con il tuo account Google.
2. Tocca **Nuovo progetto** (New project).
3. In alto a sinistra tocca **Progetto senza titolo** (Untitled project) e chiamalo `Finanze`.
4. Nel file aperto (`Codice.gs` o `Code.gs`) seleziona tutto il testo e cancellalo.
5. In un'altra scheda apri `https://comevuoitu.github.io/finanze/script-google.txt`: è lo script, senza nessuna chiave. Seleziona tutto (Cmd+A su Mac, Ctrl+A su Windows), copia e incollalo nel progetto al posto del testo cancellato.
6. Trova la riga `const CHIAVE = 'SCRIVI-QUI-LA-TUA-CHIAVE';` e sostituisci `SCRIVI-QUI-LA-TUA-CHIAVE` con una chiave segreta inventata da te.
   - Regole per la chiave: almeno 8 caratteri, meglio 20 o più; solo lettere, numeri e trattini; niente spazi, niente apostrofi.
   - Esempio di forma corretta (non usare questo): `const CHIAVE = 'lampada-blu-quarantadue-sentieri';`
   - Se usi anche altre app con uno script simile (per esempio Spese di casa), usa una chiave diversa.
   - Scrivi la chiave anche da qualche parte al sicuro: servirà al passo 3.
7. Salva: icona del dischetto, oppure Cmd+S su Mac, Ctrl+S su Windows.
8. Nella barra in alto, nel menu a tendina delle funzioni, scegli `prova` e tocca **Esegui** (Run).
9. Google chiede l'autorizzazione. È normale: lo script deve poter creare la cartella e i file sul tuo Drive, creare il foglio di riepilogo e, se lo vorrai, aggiornare i prezzi ogni sera.
   - Tocca **Esamina autorizzazioni** (Review permissions) e scegli il tuo account.
   - Se compare "Google non ha verificato questa app" (Google hasn't verified this app): tocca **Avanzate** (Advanced), poi **Vai a Finanze (non sicura)** (Go to Finanze (unsafe)). Lo script è tuo e gira solo nel tuo account.
   - Tocca **Consenti** (Allow).
10. In basso compare il "Log di esecuzione" (Execution log).

**Risultato atteso:** nel log c'è una riga che inizia con `Tutto pronto.` e sul tuo Google Drive c'è una cartella chiamata **Finanze** con dentro il foglio **Finanze (riepilogo)**.

**Se non succede:** se il log mostra un errore rosso, controlla di aver incollato tutto il file (deve iniziare con `/**` e finire con `}`) e riprova dal punto 7.

## Passo 2: pubblica lo script come applicazione web

1. In alto a destra tocca **Esegui il deployment** (Deploy), poi **Nuovo deployment** (New deployment).
2. Accanto a "Seleziona tipo" (Select type) tocca l'ingranaggio e scegli **Applicazione web** (Web app).
3. Compila così:
   - Descrizione (Description): `Finanze`
   - Esegui come (Execute as): **Me** (il tuo indirizzo email)
   - Chi ha accesso (Who has access): **Chiunque** (Anyone)
4. Tocca **Esegui il deployment** (Deploy). Se chiede di nuovo l'autorizzazione, ripeti il punto 9 del passo 1.
5. Compare la finestra con l'**URL** sotto "Applicazione web" (Web app). Tocca **Copia** (Copy) e conservalo: è l'**indirizzo dello script**.
   - L'indirizzo giusto inizia con `https://script.google.com/macros/s/` e finisce con `/exec`.
   - Non usare l'indirizzo sotto "Raccolta" (Library), se compare: è un'altra cosa.

**Perché "Chiunque" e non "Solo io":** l'app deve poter raggiungere lo script senza un login Google. Con "Solo io" lo script risponde con la pagina di accesso di Google e l'app non riesce a collegarsi. I dati restano protetti dalla chiave: senza la chiave giusta lo script non risponde con nessun dato.

**Controllo:** apri una finestra privata del browser, incolla l'indirizzo dello script e aprilo. Deve comparire una riga come `{"ok":true,"messaggio":"Il ponte Finanze è attivo."}`. Se invece compare una pagina di login Google, in "Chi ha accesso" non è stato scelto "Chiunque": rifai il passo 2 creando un nuovo deployment.

**Se durante il deployment compare "Impossibile aprire il file in questo momento"** (Sorry, unable to open the file at this time): succede quasi sempre quando nel browser sei collegato con più account Google insieme. Apri una finestra privata, entra in `https://script.google.com` solo con l'account che possiede lo script e rifai il passo 2. Prima controlla in **Esegui il deployment**, **Gestisci deployment** (Manage deployments): a volte il deployment è stato creato lo stesso e l'indirizzo `/exec` è già lì.

## Passo 3: collega l'app e scegli come partire

1. Sul telefono o sul computer apri `https://comevuoitu.github.io/finanze/`.
2. Compare la schermata **Collega Google Drive**.
   - In **Indirizzo dello script** incolla l'URL che finisce con `/exec`.
   - In **Chiave segreta** scrivi la chiave del passo 1, identica (maiuscole e minuscole contano).
   - Tocca **Collega**.
3. La prima volta compare **Collegato! Ora i dati**. Scegli una delle due strade:
   - **Inizia da zero**: crea dati vuoti con categorie già pronte (Cibo, Casa, Trasporti e altre, modificabili). È la scelta giusta per quasi tutti.
   - **Carica un dati.json**: solo se hai già un file `dati.json` di Finanze, per esempio un backup.

**Risultato atteso:** si apre la pagina **Movimenti**, in alto a destra compare "Salvato", e sul tuo Google Drive, nella cartella **Finanze**, compare il file `dati.json`. Il foglio **Finanze (riepilogo)** si riempie dopo qualche secondo.

**Se usavi Money Manager:** in Money Manager esporta i dati in **Excel (.xlsx)**. Poi in Finanze, dopo "Inizia da zero", vai in **Impostazioni**, **Importa da Money Manager**, e scegli quel file. Un pannello mostra cosa sta facendo (con qualche migliaio di righe ci vogliono pochi secondi), poi quanti movimenti ha trovato e quanti sono nuovi: tocca **Aggiungi**. L'app aggiunge i movimenti con categorie, sottocategorie, conti e valute. Legge l'export in italiano e in inglese; salta i trasferimenti tra conti e ti dice quante righe ha saltato e perché. Si può ripetere più avanti con un export nuovo: aggiunge solo i movimenti che mancano. Se ti dice che non ha trovato movimenti, usa un export in formato .xlsx (non .xls) e, se ancora non va, manda il file a chi gestisce l'app.

**Su un secondo dispositivo** (per esempio il computer dopo il telefono): apri l'app, inserisci lo stesso indirizzo dello script e la stessa chiave, tocca **Collega**. I dati compaiono da soli. Non scegliere "Inizia da zero" su un Drive che ha già i dati: l'app non lo propone, perché trova già `dati.json`.

## Passo 4: installa l'app

L'app funziona anche nel browser, ma installata si apre come un'app normale, in una finestra sua o a schermo intero, e funziona anche senza rete. Non passa da nessuno store: si installa dal browser, in pochi secondi.

**Prima di tutto:** dove c'è, il modo più semplice è il pulsante dell'app stessa. Apri l'app, vai in **Impostazioni** e tocca **Installa l'app su questo dispositivo**. Funziona con Chrome ed Edge, sul computer e su Android. Se il pulsante non c'è, segui i passi del tuo sistema qui sotto.

### iPhone e iPad (iOS e iPadOS)

1. Apri l'indirizzo dell'app con **Safari**.
2. Tocca **Condividi**. Su iOS 26 lo trovi toccando i tre puntini accanto all'indirizzo; sulle versioni precedenti è il quadrato con la freccia in basso.
3. Scorri e tocca **Aggiungi alla schermata Home** (Add to Home Screen).
4. Su iOS 26 lascia accesa la voce **Apri come app web** (Open as Web App). Tocca **Aggiungi** (Add).

Sull'iPhone l'app installata ha una memoria sua, separata da Safari: la prima volta che la apri dall'icona inserisci di nuovo l'indirizzo dello script e la chiave. Anche Chrome e gli altri browser su iPhone hanno **Aggiungi alla schermata Home** nel menu Condividi, ma con Safari è più sicuro.

### Android

1. Apri l'indirizzo dell'app con **Chrome**.
2. Tocca il menu **⋮** in alto a destra, poi **Aggiungi a schermata Home** (Add to Home screen).
3. Scegli **Installa** (Install) e conferma.

Con **Samsung Internet**: menu ≡, **Aggiungi pagina a** (Add page to), **Schermata Home** (Home screen). Se Android dice che l'app non può essere installata, vedi "Problemi comuni".

### Mac (macOS)

- **Con Safari** (macOS Sonoma o successivo): apri l'indirizzo dell'app, poi menu **File**, **Aggiungi al Dock** (Add to Dock), e **Aggiungi**. L'app compare nel Dock e nella cartella Applicazioni.
- **Con Chrome**: apri l'indirizzo, clicca l'icona di installazione a destra nella barra dell'indirizzo, oppure menu **⋮**, **Trasmetti, salva e condividi** (Cast, save and share), **Installa pagina come app** (Install page as app). Poi **Installa**.

### Windows

- **Con Edge**: apri l'indirizzo dell'app, clicca l'icona di installazione nella barra dell'indirizzo, oppure menu **…**, **App** (Apps), **Installa questo sito come app** (Install this site as an app). Poi **Installa**.
- **Con Chrome**: menu **⋮**, **Trasmetti, salva e condividi** (Cast, save and share), **Installa pagina come app** (Install page as app), poi **Installa**.

L'app compare nel menu Start e si può fissare sulla barra delle applicazioni. Firefox sul computer non installa le app web: usa Edge o Chrome.

### Disinstallare

- **iPhone, iPad e Android:** tieni premuta l'icona e scegli **Rimuovi app** o **Disinstalla**.
- **Mac:** con Safari trascina l'app dalla cartella Applicazioni nel Cestino; con Chrome apri l'app, menu **⋮**, **Disinstalla Finanze**.
- **Windows:** **Impostazioni**, **App**, cerca Finanze e **Disinstalla**; oppure, dall'app aperta, menu **…**, **Disinstalla**.

Disinstallare non cancella i dati: stanno sul tuo Google Drive. Reinstallando basta inserire di nuovo l'indirizzo dello script e la chiave.

**Scorciatoie su Android:** tieni premuta l'icona dell'app installata: compaiono **Nuova uscita**, **Nuova entrata**, **Statistiche** e **Patrimonio**. Tenendo premuta una scorciatoia e trascinandola puoi metterla nella schermata Home come icona a sé: per esempio un tasto che apre subito il modulo di una nuova uscita. Un widget vero, con i numeri sulla schermata Home, non si può fare con un'app web come questa: le scorciatoie sono la cosa più vicina. Su iPhone le scorciatoie non ci sono.

## Come è fatta l'app

In basso ci sono quattro sezioni e, al centro, il pulsante **+**. Il **+** aggiunge un movimento; dentro un gruppo di spese comuni aggiunge una spesa del gruppo.

- **Movimenti** (la prima pagina): in alto il riquadro del mese con entrate, uscite, saldo e le barre degli ultimi sei mesi. Le frecce cambiano mese; toccando una barra vai a quel mese. Sotto ci sono la ricerca con il tasto **Filtra**, i filtri per tipo e per conto e l'elenco giorno per giorno. Tocca un movimento per modificarlo, duplicarlo o eliminarlo.
- **Statistiche:** mese, anno o tutto il periodo; grafico entrate e uscite; ciambella e classifica delle categorie. Tocca una categoria per vedere le sue sottocategorie; tocca una sottocategoria per vederla **mese per mese** (per esempio quanto spendi in caffè ogni mese), con la media mensile e il riepilogo anno per anno.
- **Comuni:** i gruppi di spese comuni (vedi "Spese comuni" più sotto).
- **Patrimonio:** il valore di tutto (depositi, titoli, fondo pensione, liquidità) con il grafico nel tempo. Scorri il dito sul grafico per leggere il valore di un giorno. Sotto, la divisione del patrimonio, i titoli con quote, valore e guadagno, e gli strumenti: Ribilanciamento, Fondo di emergenza, Piano di accumulo, Dove risparmiare. Fino alla versione 1.3 c'era anche una sezione Investimenti: ora è tutto qui.
- **L'occhio** in alto nasconde tutti gli importi, per esempio quando usi l'app davanti ad altre persone. Le percentuali restano visibili. Si ritocca per mostrarli di nuovo.
- **L'ingranaggio** apre le Impostazioni.

## Sul computer

Su uno schermo largo le sezioni stanno in una barra a sinistra, con il pulsante **Nuovo movimento** in cima (dentro un gruppo diventa **Nuova spesa**). I moduli si aprono al centro dello schermo e i grafici usano tutta la larghezza.

Scorciatoie da tastiera, quando non stai scrivendo in un campo:

- **N** (o **+**): nuovo movimento, oppure nuova spesa se sei in un gruppo;
- **/**: va alla ricerca, dove c'è;
- **1**, **2**, **3**, **4**: Movimenti, Statistiche, Comuni, Patrimonio;
- **Esc**: chiude il modulo aperto. **Invio** in un modulo salva.

Per averla come un'app vera anche sul computer, installala (vedi il passo 4, Mac o Windows): si apre in una finestra sua.

## Primi passi

- **Un movimento:** tocca **+**, scegli **Uscita**, **Entrata** o **Giroconto**, scrivi l'importo, scegli categoria, sottocategoria e conto (per il giroconto: da quale conto a quale), poi **Salva**. Valuta diversa dall'euro: scegli la valuta accanto all'importo; l'app mostra il controvalore in euro e puoi correggere il cambio.
- **Nuove categorie, sottocategorie e conti:** direttamente nel modulo del movimento con **+ Nuova**, oppure in **Impostazioni**, **Categorie e sottocategorie** e **Conti**. Rinominando una categoria o un conto si aggiornano anche tutti i movimenti. Una categoria con movimenti si toglie spostando i suoi movimenti in un'altra.
- **Valute:** in **Impostazioni**, **Valute e cambi**: quanti euro vale 1 unità di ogni valuta.
- **Titoli:** in **Patrimonio**, sotto i titoli, **Nuovo titolo** (oppure **Impostazioni**, **Aggiungi un titolo**). Poi **Nuovo acquisto** per ogni titolo: nel modulo scegli il titolo dall'elenco. Scrivi nome, ISIN, classe (Azioni, Obbligazioni e così via), valuta del prezzo e, se vuoi i prezzi automatici, il codice Google Finance (vedi sotto). Poi **Nuovo acquisto** per ogni acquisto: data, quote, prezzo medio. Quote, carico e guadagno li calcola l'app. Per una vendita scrivi le quote con il meno davanti.
- **Depositi vincolati:** in **Patrimonio**, la riga dei depositi, poi **Aggiungi**: importo, tasso lordo, inizio e scadenza. In **Accredito degli interessi** scegli quando la banca paga gli interessi: **Alla scadenza**, **Ogni anno** oppure **Ogni tre mesi**.
  - Con "Ogni anno" o "Ogni tre mesi" l'app calcola ogni accredito, netto di ritenuta e bollo, e lo mostra nella linea ("già accreditati"). Se lasci la spunta **Registra ogni accredito come entrata nei Movimenti**, a ogni data di accredito aggiunge da sola un'entrata "Interessi", sul conto della linea se l'hai scelto; l'ultimo pezzo arriva alla scadenza.
  - Per una linea iniziata da tempo puoi decidere se registrare anche gli accrediti già passati (spunta **Anche gli accrediti già passati**) oppure solo i prossimi, per esempio se li avevi già segnati a mano.
  - Esempio: 10.000 € al 3% lordo con accredito annuale: 300 € lordi, meno il 26% di ritenuta (78 €) e lo 0,2% di bollo (20 €), fanno 202 € netti l'anno.
- **Fondo pensione:** in **Patrimonio**, la riga del fondo: **Aggiorna posizione** (posizione e versato dall'area riservata), **Modifica anni** (dagli estratti annuali: versato, risultato, valore quota), **Rendimenti e costi** (TER e confronto con il benchmark).
- **Liquidità:** in **Patrimonio**, la riga Liquidità, **Aggiorna saldi**: i saldi dei conti e i soldi da investire. Un conto può anche aggiornarsi da solo con i movimenti: vedi "Conti e saldi".
- **Ribilanciamento:** in **Patrimonio**, **Ribilanciamento**: imposta gli obiettivi per classe (devono fare 100%) e la liquidità da investire; l'app dice quanto comprare di ogni titolo. Un titolo segnato "resta com'è" non viene toccato.
- **Fondo di emergenza:** in **Patrimonio**, **Fondo di emergenza**: spese mensili, mesi di copertura e quali soldi ne fanno parte. Scegli uno o più **conti** e uno o più **depositi**; finché non scegli, l'app non ne conta nessuno. Un conto o un deposito aggiunto dopo resta fuori finché non lo selezioni. L'app propone la media delle tue uscite degli ultimi 12 mesi.
- **Dove risparmiare:** in **Statistiche** (oppure in **Patrimonio**, sezione Strumenti) tocca **Dove risparmiare**. L'app usa gli ultimi 12 mesi interi: entrate e uscite medie, quanto resta al mese, spese fisse e variabili, e le piccole spese frequenti che pesano di più. Su ogni spesa variabile c'è un cursore: spostalo per vedere quanto risparmieresti riducendola. Tocca "fissa" o "variabile" per cambiare il tipo di una categoria. Se non tutte le tue entrate passano dall'app, tocca **Scrivi le entrate reali**: il calcolo di quanto puoi accantonare diventa giusto.
- **Piano di accumulo:** in **Patrimonio**, **Piano di accumulo**, oppure dal pulsante in fondo a Dove risparmiare. Scegli quanto versare al mese e per quanti anni: l'app mostra quanto potrebbe diventare con il rendimento ipotizzato, in uno scenario prudente e in uno favorevole, dopo le tasse e in soldi di oggi. Con un obiettivo (per esempio 100.000 €) ti dice quanto serve al mese. Divide anche il versamento tra le classi secondo gli obiettivi del Ribilanciamento. È una simulazione, non una previsione.
- **Excel:** in **Impostazioni**, **Scarica Excel**: investimenti, movimenti e riepiloghi in un unico file.

## Prezzi automatici dei titoli

I prezzi vengono da Google Finance attraverso il tuo script. Per ogni titolo serve il suo **codice Google Finance**, nella forma `BORSA:SIGLA`.

- Esempi di borse: `BIT` Borsa Italiana, `EPA` Euronext Parigi, `AMS` Euronext Amsterdam, `ETR` Xetra, `LON` Londra, `NYSE` e `NASDAQ` per gli Stati Uniti.
- Esempi di codici: `BIT:SWDA`, `ETR:EUNL`, `NASDAQ:AAPL`.
- Puoi scrivere **più codici separati da uno spazio**, per esempio `BIT:SWDA ETR:EUNL`: lo script usa il primo che risponde. È utile perché Google Finance non copre tutte le borse per tutti i titoli.
- Il prezzo che arriva è nella valuta di quella borsa: deve coincidere con la **valuta del prezzo** scelta nel titolo. Un titolo americano (`NYSE`, `NASDAQ`) ha il prezzo in dollari: imposta la valuta **USD** e il cambio in **Valute e cambi**.

Come si aggiornano:

- **All'apertura dell'app**, una volta al giorno: l'app chiede i prezzi e li salva da sola.
- **Ogni sera verso le 19**, anche ad app chiusa: in **Impostazioni** tocca **Prezzi aggiornati ogni sera** finché compare "attivo". Il sabato e la domenica non aggiorna.
- **A mano:** in **Patrimonio**, **Aggiorna prezzi**, poi **Prendi da Google Finance adesso**, oppure scrivi tu i prezzi.

Per sicurezza, un prezzo che si discosta di più del 30% dal precedente non viene salvato in automatico: di solito vuol dire un codice sbagliato o una valuta diversa. Ogni aggiornamento aggiunge un punto al grafico del Patrimonio.

## Cercare e filtrare i movimenti

Nella pagina Movimenti, la casella **Cerca nei movimenti** cerca una parola in tutti i mesi: nella nota, nella categoria, nella sottocategoria, nel conto o nell'importo.

Per cercare in modo più preciso tocca **Filtra**, accanto alla ricerca. Nel pannello puoi combinare:

- **Parola chiave**, come nella ricerca;
- **Tipo**: tutti, uscite, entrate o giroconti;
- **Periodo**: questo mese, mese scorso, ultimi 3 mesi, quest'anno, anno scorso, oppure le date che vuoi in **Dal** e **Al**;
- **Categoria**: toccandone una si aprono le sue sottocategorie, con **Tutte** e **Senza sottocategoria**. Toccala di nuovo per toglierla.

Il tasto in fondo dice quanti movimenti trovi mentre scegli; toccalo per vederli. **Azzera** toglie tutti i filtri del pannello.

Con un filtro attivo, il riquadro in alto mostra entrate, uscite e saldo dei soli movimenti trovati. Sotto la ricerca compaiono i filtri attivi: tocca la **✕** per toglierne uno, oppure **Azzera tutto** per tornare al mese. Il tasto **Filtra** mostra quanti filtri sono attivi. I tasti Uscite, Entrate e dei conti sotto la ricerca funzionano anche insieme ai filtri.

## Movimenti ricorrenti

Per le spese e le entrate che tornano sempre uguali (affitto, abbonamenti, stipendio, un bonifico al mese verso il conto risparmi):

1. Tocca **+** e scrivi il movimento come al solito, con la data del primo (anche nel passato).
2. In fondo, in **Si ripete**, scegli ogni quanto: ogni settimana, ogni due settimane, ogni mese, ogni due, tre o sei mesi, ogni anno. Se ha una fine, scrivila in **Fino al**.
3. **Salva.**

Da quel momento l'app aggiunge il movimento da sola nel giorno giusto, quando la apri: se il primo è nel passato, aggiunge subito anche quelli tra allora e oggi. Il giorno del mese resta quello del primo (il 31 diventa l'ultimo giorno nei mesi più corti). I movimenti aggiunti sono movimenti normali: puoi modificarli o cancellarli uno per uno, e uno cancellato non torna.

In **Impostazioni**, **Movimenti ricorrenti** trovi l'elenco con la prossima data e, in alto, quanto fanno in media al mese le uscite e le entrate fisse. Toccandone uno cambi importo, frequenza, date, categoria, conto e nota (vale per i prossimi; quelli già aggiunti restano), oppure **Interrompi**. Anche aprendo un movimento ricorrente trovi **Modifica la ricorrenza**.

## Conti e saldi

All'inizio i saldi della liquidità si scrivono a mano. Ogni conto può anche **seguire i movimenti**, così il saldo si aggiorna da solo.

1. In **Patrimonio**, tocca la riga **Liquidità**, poi un conto e **Correggi o collega** (oppure **Nuovo conto**).
2. Scrivi il **saldo vero**, come lo vedi in banca, e la data a cui si riferisce. La data proposta è oggi: il saldo riparte da quel numero e contano solo i movimenti fatti da quel momento. Se scrivi una data passata, vale come saldo della fine di quel giorno e l'app aggiunge i movimenti venuti dopo; prima di salvare ti dice quanto fa oggi.
3. Lascia la spunta **Aggiorna il saldo con i movimenti** e scegli i **modi di pagamento che passano da qui**: per esempio carta di debito e bonifici per il conto corrente. Il nome del conto stesso è già selezionato e non si può togliere: i movimenti registrati con quel nome contano sempre. Contanti, buoni pasto e simili lasciali fuori, oppure fanne un conto a sé.
4. **Salva.**

Da quel momento cambiano il saldo:

- le **entrate** e le **uscite** con quel conto o con uno dei suoi modi di pagamento;
- i **giroconti** (il **+**, poi **Giroconto**): soldi spostati tra due conti, per esempio un prelievo dal conto ai contanti. Non sono né entrate né uscite e non entrano nelle statistiche;
- gli **acquisti di titoli** con "Pagato dal conto" (per una vendita, con le quote negative, il ricavato entra nel conto);
- i **depositi** con "Soldi presi dal conto". Quando una linea scade, aprila e tocca **Scaduto: rimetti … sul conto**: la linea sparisce e i soldi tornano sul conto. Gli interessi registrali come entrata.

**Quando il numero non torna.** Il saldo calcolato è giusto solo se registri tutto quello che passa dal conto. Quando controlli la banca, scrivi il saldo vero (dal conto oppure con **Aggiorna saldi**): l'app ti dice la differenza con quello calcolato e riparte da lì. Niente si conta due volte: quello che era già registrato fino a quel momento resta dentro il saldo scritto. Un movimento con una data futura conta quando arriva il suo giorno.

**Il saldo movimento per movimento.** Toccando un conto vedi tutto quello che lo tocca, e sotto ogni importo il saldo dopo quel movimento. La barra blu resta ferma in alto e, mentre scorri, mostra il saldo in quel punto: confrontalo con quello della banca per trovare dove i due numeri si separano.

- Le righe **Saldo scritto da te** sono i saldi che hai scritto a mano. Se i movimenti non portavano a quel numero, la riga è arancione e dice la differenza: il movimento mancante o sbagliato è tra quella riga e il saldo scritto prima. Quando lo sistemi, la differenza va a zero.
- Prima del primo saldo scritto, i saldi sono ricostruiti all'indietro.
- **Già nel saldo scritto** vuol dire che hai aggiunto quel movimento dopo aver scritto il saldo, ma con una data precedente: non lo cambia.
- **Questo conto è fermo** vuol dire che non segue i movimenti: tocca **Collegalo ai movimenti**.

Alla pagina arrivi anche da **Movimenti**, scegliendo il conto tra i filtri. **Correggi o collega** apre le impostazioni del conto. Rinominando un conto si aggiornano anche movimenti, acquisti e depositi che lo usano.

### Conti deposito con interessi

Un conto deposito da cui puoi prendere i soldi quando vuoi (come quello di Revolut) si aggiunge da **Patrimonio**, **Aggiungi conto**, sotto l'elenco. Scrivi nome e saldo, scegli **Fuori dalla liquidità** se non vuoi contarlo lì, metti la spunta **Dà interessi**, poi:

- **Interesse annuo lordo %**, come lo indica la banca;
- **Accreditati**: ogni giorno, ogni mese o ogni anno;
- **Scadenza (facoltativa)**: se la scrivi, gli interessi si fermano quel giorno; vuota vuol dire sempre svincolabile.

L'app calcola gli interessi ogni giorno sul saldo della sera, toglie la ritenuta (quella scritta in **Depositi**, **Ritenuta e bollo**) e li aggiunge da sola al saldo. Il bollo non è compreso. Nella pagina del conto gli interessi sono raccolti in righe **Interessi**; non diventano entrate nei Movimenti. Quando la banca cambia il tasso, scrivi quello nuovo: vale da oggi, gli interessi già maturati restano. Per versare o prelevare usa un **giroconto**. Gli interessi si possono attivare su qualsiasi conto che segue i movimenti, con la spunta **Dà interessi**.

### Dove conta un conto

Nelle impostazioni di ogni conto, **Dove conta** ha tre scelte:

- **Dentro la liquidità**: entra nella liquidità e nel patrimonio;
- **Fuori dalla liquidità**: ha una riga sua in Patrimonio e conta nel totale, ma non nella liquidità;
- **Non contarlo**: vedi saldo e movimenti, ma non entra né nella liquidità né nel patrimonio. È la scelta per un **conto comune**.

Nei giroconti ci sono due voci speciali, che non sono conti: **Spese comuni** (soldi anticipati per altri o restituiti nei gruppi) e **Investimenti** (soldi che vanno o tornano da titoli e depositi, quando non li registri da lì).

## Spese comuni

Funziona come Splitwise: ogni gruppo ha le sue persone, le sue spese e i suoi saldi. Si apre dalla sezione **Comuni** in basso.

### Creare un gruppo

1. In **Comuni** tocca **Nuovo gruppo**.
2. La prima volta l'app chiede **Come ti chiami nei gruppi?**: scrivi il tuo nome, per esempio `Marco`. È il nome che vedranno le persone che inviti. Si cambia in **Impostazioni**, **Il tuo nome nei gruppi**.
3. Scrivi il nome del gruppo (es. `Casa`), scegli la valuta principale e un colore, oppure un'immagine.
4. Aggiungi le persone: scrivi il nome e tocca **Aggiungi**. Le persone sono solo nomi, senza account né email. La stessa persona può stare in più gruppi: mentre scrivi, l'app propone le persone che hai già.
   - Se scrivi un nome che hai già (per esempio una seconda `Giulia`), l'app chiede se è la stessa persona. Se è un'altra, scrivi come la distingui (es. `lavoro`): da lì in poi la vedi come `Giulia (lavoro)`.
5. Tocca **Crea il gruppo**. Serve la connessione.

**Risultato atteso:** si apre il gruppo vuoto e su Google Drive, nella cartella **Finanze/spese-comuni**, compare un file nuovo.

Nella pagina del gruppo, **Gruppo** apre le impostazioni: nome, colore, immagine, valuta e persone (si toglie solo chi non ha spese).

### Trovare i gruppi: filtro per persona e ordine

Sotto i pulsanti di Comuni ci sono due comandi:

- **Tutte le persone**: scegli una persona e vedi solo i gruppi in cui c'è. In alto compare "Con *nome*" con il saldo tra te e lei in tutti i gruppi; in ogni riga vedi quanto vi dovete in quel gruppo. Il saldo tra due persone segue "chi deve a chi" del gruppo: nei gruppi di due persone è esattamente il saldo; nei gruppi più grandi è quanto passa tra voi due nel modo più breve per mettere tutti in pari.
- **Ultima spesa / A-Z**: ordina i gruppi per data dell'ultima spesa (i più recenti in cima) oppure in ordine alfabetico. L'app ricorda la scelta.

### Archivio e cestino

- **Metti in archivio**, in fondo alla pagina del gruppo: il gruppo sparisce dall'elenco ma resta consultabile in "Gruppi archiviati", in fondo a Comuni. Dallo stesso pulsante lo togli dall'archivio. Nell'elenco, **Metti in archivio i gruppi in pari** archivia in un colpo tutti i gruppi in cui nessuno deve niente a nessuno.
- **Elimina il gruppo**, in fondo alla pagina del gruppo (o nelle impostazioni del gruppo): chiede conferma e mette il gruppo nel **Cestino**, in fondo a Comuni. Per 30 giorni puoi toccare **Recupera** e il gruppo torna com'era, con tutte le spese e gli inviti. Intanto nessuno lo può modificare e i link di invito non funzionano. Dopo 30 giorni sparisce da solo; su Drive ne resta una copia nei backup. **Elimina per sempre** (due tocchi) lo toglie subito.
- Se sei invitato, il pulsante si chiama **Togli da questa app**: il gruppo va nel cestino solo sul tuo telefono, per chi te l'ha condiviso non cambia niente.

### Aggiungere e dividere una spesa

1. Nel gruppo tocca **+ Spesa** (oppure il **+** in basso).
2. Scrivi descrizione e importo; la valuta parte da quella del gruppo e si può cambiare.
3. **Pagato da**: tocca chi ha pagato. Se hanno pagato in più, tocca **Più persone** e scrivi quanto ha pagato ognuno: la somma deve fare il totale.
4. **Diviso**, quattro modi:
   - **In parti uguali**: tra le persone spuntate.
   - **Importi**: quanto tocca a ognuno, in euro (o nella valuta della spesa).
   - **%**: le percentuali, che devono fare 100.
   - **Quote**: per esempio 2 a te e 1 ad Anna, cioè due terzi e un terzo.
   Accanto a ogni persona compare la sua parte. Sotto c'è scritto "Il totale torna al centesimo" oppure cosa manca: finché non torna, la spesa non si salva.
5. Facoltativi: data, categoria, note.
6. **Aggiungi ai miei Movimenti** (spenta di partenza; c'è nei tuoi gruppi e in quelli a cui sei invitato, se usi Finanze anche per i tuoi soldi): se la spunti scegli **categoria**, **sottocategoria** e **conto**. Nei Movimenti va un'uscita di **tutto quello che hai pagato tu**, come succede sul conto. Esempio: paghi 30 € una cena per due; nei Movimenti vanno 30 € di uscita. Quando l'altra persona ti restituisce 15 €, registri il pagamento con la spunta (vedi sotto) e diventano un'entrata. Se la spesa l'ha pagata un altro, adesso non va niente: va un'uscita quando restituisci la tua parte. L'app scrive sotto la casella cosa succederà.
7. Tocca **Salva**.

**Come si arrotonda.** I conti sono fatti in centesimi interi. Quando una divisione non torna esatta, ognuno riceve prima la sua parte arrotondata per difetto; i centesimi che avanzano vanno, uno a testa, a chi ha la parte decimale più grande, e a parità a chi viene prima nell'elenco delle persone del gruppo. Per esempio 10,00 € in tre parti uguali fanno 3,34 + 3,33 + 3,33: il centesimo in più va alla prima persona dell'elenco. Il totale torna sempre al centesimo.

Per modificare o eliminare una spesa, toccala nell'elenco. **Elimina** chiede di toccare una seconda volta per conferma. In alto c'è la ricerca nelle spese del gruppo.

### Rimborsi, saldi e chi deve a chi

- **Registra un pagamento**: un rimborso tra due persone, per esempio "Anna mi ha dato 50 €". Entra nei saldi come una voce a parte.
- **Saldi**: per ogni persona, quanto deve ricevere (verde) o dare (arancione).
- **Chi deve a chi**: il numero minimo di passaggi di soldi per mettere tutti in pari. Accanto a ogni passaggio, **Registra** apre il pagamento già compilato.
- In **Comuni**, in alto, **Nel complesso** somma i tuoi saldi di tutti i gruppi: "devi ricevere" e "devi dare". Sotto ogni gruppo ci sono le tue partite con le altre persone, per esempio "Anna ti deve 25,00 €".
- **Excel**: nel gruppo scarica un file con tre fogli (Spese con la divisione per persona, Saldi, Chi deve a chi); in **Comuni** (o in **Impostazioni**) c'è l'Excel con tutti i gruppi insieme.

### Gruppi con più valute

Se nelle spese ci sono più valute, per esempio un viaggio con spese in euro, dollari e sterline, saldi e "chi deve a chi" si possono vedere **tutti in una valuta**, al cambio del giorno della Banca centrale europea.

- In **Saldi** e in **Chi deve a chi** compare **Mostra in**: scegli una delle valute usate nel gruppo, oppure **Valute separate** per vederle una per una come prima. Di partenza l'app usa la valuta del gruppo. La scelta resta salvata per ogni gruppo.
- In **Comuni**, sotto **Nel complesso**, lo stesso **Mostra in** vale per il riepilogo di tutti i gruppi; di partenza è l'euro.
- Per i cambi serve la rete: l'app li prende una volta ogni qualche ora e li tiene sul telefono. Senza cambi mostra le valute separate e lo dice.
- **Registrare i pagamenti**: quando tocchi **Registra** su un passaggio in una valuta sola ma nel gruppo ci sono saldi in altre valute, l'app ti chiede prima di **convertire i saldi**: aggiunge al gruppo due voci «Cambio valuta» per ogni altra valuta, che portano a zero i saldi in quella valuta e li trasformano nella valuta scelta, al cambio di quel giorno. Le spese restano come sono. Così i conti tornano anche se poi il cambio si muove. Se cambi idea, elimina quelle voci. Lo stesso si fa in un colpo con **Converti tutti i saldi in …**, sotto "Chi deve a chi".

Esempio: Marco ha pagato un hotel da 300 $ per tre, Anna una cena da 90 € e Carlo un treno da 60 £. Con 1 $ = 0,80 € e 1 £ = 1,25 €, in euro Marco riceve 105,00 €, Anna deve 45,00 € e Carlo 60,00 €.

Le spese si possono aggiungere anche senza rete: restano sul telefono e partono appena torna la connessione (in alto in Comuni compare "N modifiche da salvare"). Creare un gruppo, invitare e importare richiedono la rete.

**Una spesa già nel gruppo**, anche aggiunta da altri: aprila e tocca **Aggiungi ai miei Movimenti**. Il pulsante c'è se l'hai pagata tu (va un'uscita di quello che hai pagato) o se è un pagamento tuo; il movimento resta collegato alla spesa, così riaprendola vedi "Nei tuoi Movimenti" e non la aggiungi due volte. Il gruppo non cambia: il movimento va solo nei tuoi dati.

Quando **registri un pagamento** che riguarda te, puoi spuntare **Registra anche nei miei Movimenti** e scegliere categoria e conto. Se ti restituiscono dei soldi diventa un'**entrata** (l'app propone la categoria "Rimborsi"); se li restituisci tu diventa un'**uscita**. Così nei Movimenti c'è esattamente quello che entra ed esce dal conto. Le uscite delle spese di gruppo mostrano quanto hai anticipato, non solo la tua parte: se vuoi vederle a parte nelle statistiche, usa per loro una categoria apposta, per esempio "Spese comuni".

### Importare un gruppo da Splitwise

1. Sul **sito** di Splitwise (dal computer), apri il gruppo, menu del gruppo, **Esporta come foglio di calcolo** (in inglese *Export as spreadsheet*): si scarica un file `.csv`. Uno per gruppo. L'app legge sia i file in italiano sia quelli in inglese.
2. In Finanze, **Comuni**, tocca **Importa da Splitwise** e scegli il file.
3. Compare l'anteprima: numero di spese e pagamenti, periodo, valute e persone.
   - Scegli **quale colonna sei tu**.
   - Per le altre persone scegli se sono persone che hai già in Finanze o persone nuove.
   - Controlla il nome del gruppo.
4. Tocca **Importa**.

**Risultato atteso:** compare "Import riuscito" e la frase "I saldi calcolati coincidono al centesimo con il saldo totale del file" (la riga *Bilancio totale*, o *Total balance*). Se invece i saldi non coincidono, l'app mostra una tabella con le differenze persona per persona.

**Tanti gruppi in una volta.** Al punto 2 puoi selezionare più file insieme. L'app trova da sola la tua colonna (quella con il tuo nome, vedi Impostazioni, "Il tuo nome nei gruppi") e considera la stessa persona chi ha lo stesso nome in file diversi. Ti mostra l'elenco dei gruppi con il tuo saldo in ognuno: togli la spunta a quelli che non vuoi. Con la casella "Metti in archivio i gruppi già in pari" i viaggi chiusi finiscono subito nell'archivio. Alla fine vedi una tabella con l'esito di ogni gruppo.

Ogni riga del file entra con l'effetto netto di ciascuno (quanto ha pagato meno la sua parte), come in Splitwise; le righe con categoria "Pagamento" (o "Payment") entrano come pagamenti. Le spese importate si possono modificare: se cambi gli importi, diventano spese normali divise per importi. Se importi due volte lo stesso file ottieni due gruppi uguali: elimina quello in più.

### Invitare una persona in un gruppo

Puoi far vedere un gruppo a un'altra persona senza darle la tua chiave e senza mostrarle nient'altro.

1. Apri il gruppo e tocca **Invita**.
2. Scrivi per chi è (es. `Anna`) e scegli il permesso: **Solo guardare** oppure **Può aggiungere e modificare** le spese di quel gruppo.
3. Tocca **Crea il link**, poi **Copia il link** o **Condividi**, e mandalo alla persona.

Puoi creare più link per lo stesso gruppo, ognuno con il suo permesso.

**Rivedere un link più tardi.** In **Invita** ogni invito ha **Vedi e condividi**: riapre il link per copiarlo o mandarlo. Per sicurezza su Drive lo script tiene solo un'impronta del codice, non il codice; il link lo conserva solo il dispositivo su cui l'hai creato, come la tua chiave. Su un altro dispositivo, o per i link creati prima della versione 2.5.2, al suo posto c'è **Rifai il link**: crea un link nuovo per la stessa persona con lo stesso permesso, e quello vecchio smette di funzionare (va bene se non l'avevi ancora mandato; altrimenti manda quello nuovo).

**Cosa vede chi riceve il link:** solo quel gruppo, cioè spese, saldi e chi deve a chi. Niente movimenti, patrimonio, altri gruppi o impostazioni. Con "Solo guardare" non può scrivere; con "Può aggiungere e modificare" può aggiungere, modificare ed eliminare spese e pagamenti, ma non può cambiare nome, persone o inviti del gruppo. Il controllo lo fa lo script, non solo l'app.

### Revocare un invito

1. Apri il gruppo e tocca **Invita**.
2. Accanto all'invito tocca **Revoca**, poi tocca di nuovo per conferma.

Il codice di quel link smette di funzionare subito. Chi lo aveva vede "invito revocato" e l'ultima copia salvata sul suo telefono, senza aggiornamenti.

### Se ti hanno invitato

1. Apri il link che ti hanno mandato. Si apre Finanze con il gruppo. Se non usi Finanze per i tuoi soldi, non serve collegare nessun Google Drive: vedi solo i gruppi a cui sei invitato.
2. Scegli **chi sei** tra le persone del gruppo (es. "Sono Anna"): il tuo saldo è quello in evidenza. Si cambia toccando "cambia".
3. Se hai il permesso, aggiungi spese con **+ Spesa** o con il **+** in basso.

**Su iPhone**, se hai installato Finanze sulla schermata Home, il link si apre in Safari e non nell'app installata. Allora: copia il link, apri Finanze dalla Home, vai in **Comuni** e tocca **Ho un link di invito**, poi incollalo. La stessa cosa funziona su ogni telefono, ed è utile anche se il link non si apre.

Se usi già Finanze con il tuo Google Drive, i gruppi a cui sei invitato compaiono in **Comuni**, sotto "Condivisi con te", accanto ai tuoi. **Basta aprire il link su un dispositivo:** l'invito si salva nei tuoi dati sul tuo Drive e compare da solo anche sugli altri dispositivi collegati (telefono e computer), insieme a chi sei nel gruppo. Se togli per sempre un gruppo da un dispositivo, sparisce anche dagli altri. Chi usa Finanze solo per i gruppi, senza il proprio Google Drive, deve invece aprire il link su ogni dispositivo.

## Condividere con la famiglia

Per far vedere o modificare **un solo gruppo di spese comuni**, usa gli inviti (vedi sopra): è il modo giusto, perché non dai la chiave.

Per far usare **tutti gli stessi dati** a un'altra persona, dalle tre cose:

1. l'indirizzo dell'app;
2. l'indirizzo dello script (finisce con `/exec`);
3. la chiave.

Mandale la chiave in un messaggio separato. Con la chiave si possono leggere e modificare tutti i dati. Se due persone modificano nello stesso momento, l'app unisce le modifiche.

Per togliere l'accesso a qualcuno: cambia la chiave nello script e pubblica una nuova versione (vedi sotto), poi inserisci la nuova chiave sui tuoi dispositivi (**Impostazioni**, **Cambia collegamento**).

Per far usare l'app a qualcuno **con i suoi dati**, mandagli l'indirizzo dell'app: nella prima schermata c'è **Prima volta? Leggi la guida**, e segue i passi da 1 a 4 con il suo account Google. La guida si legge anche qui: `https://comevuoitu.github.io/finanze/GUIDA.md`.

## Backup e sicurezza

- Lo script salva da solo un **backup a settimana** di `dati.json` nella cartella **Finanze/backup** e tiene quelli dell'ultimo anno.
- Anche i gruppi di spese comuni hanno un backup a settimana, nella cartella **Finanze/backup/spese-comuni** (e uno quando un gruppo viene eliminato). Per tornare a una copia di un gruppo, scarica quel file da Drive e mandalo a chi ti aiuta: va rimesso al posto del file del gruppo in **Finanze/spese-comuni**.
- In **Impostazioni**, **Backup automatici**, puoi tornare a un backup. Prima di ogni ripristino lo script salva comunque una copia dei dati attuali.
- In **Impostazioni**, **Scarica dati.json**, salvi una copia sul dispositivo; con **Ripristina da un file dati.json** la ricarichi.
- La chiave non va mai scritta nell'app pubblica, in un sito o in un messaggio pubblico.

## Aggiornare lo script a una nuova versione

Serve solo quando in **Impostazioni**, **Novità e versioni**, una versione dice "Script Google: DA AGGIORNARE", oppure quando l'app te lo chiede.

1. Apri `https://script.google.com`, poi il progetto **Finanze**.
2. Prima di tutto copia la tua chiave dalla riga `const CHIAVE = '...';` e tienila da parte.
3. Cancella tutto il testo di `Code.gs` e incolla quello nuovo, copiato da `https://comevuoitu.github.io/finanze/script-google.txt`.
4. Rimetti la tua chiave nella riga `const CHIAVE`. Salva.
5. Esegui `prova` una volta: se la nuova versione ha bisogno di permessi nuovi, Google li chiede adesso.
6. Tocca **Esegui il deployment** (Deploy), poi **Gestisci deployment** (Manage deployments), poi la **matita** (Edit).
7. In **Versione** (Version) scegli **Nuova versione** (New version) e tocca **Esegui il deployment** (Deploy).

**Importante:** non creare un "Nuovo deployment" per aggiornare. Con "Gestisci deployment" l'indirizzo `/exec` resta lo stesso e non devi ricollegare i dispositivi. Con un nuovo deployment l'indirizzo cambia.

La versione dello script è scritta nella prima riga di commento di `Code.gs`. Lo storico in **Novità e versioni** dice per ogni versione se lo script va aggiornato.

## Problemi comuni

| Cosa vedi | Cosa fare |
|---|---|
| "L'indirizzo deve iniziare con https://script.google.com/macros/s/ e finire con /exec" | Hai incollato l'indirizzo sbagliato. Copia quello sotto "Applicazione web" (passo 2, punto 5). |
| "Chiave sbagliata" | La chiave nell'app è diversa da quella nello script. Controlla maiuscole, minuscole e spazi. |
| Su un dispositivo (per esempio il computer) non vedi le novità | In **Impostazioni**, in fondo, **Novità e versioni** mostra la versione. Se è vecchia, ricarica la pagina forzando: sul Mac Cmd+Maiusc+R, su Windows Ctrl+F5; sul telefono chiudi l'app del tutto e riaprila. Aggiorna tutti i dispositivi: una versione vecchia non conosce i campi nuovi e, salvando i saldi, può togliere i collegamenti dei conti. |
| Il saldo calcolato di un conto non torna con la banca | Manca qualche movimento, oppure un modo di pagamento non è collegato al conto giusto. Tocca il conto in **Liquidità** e scorri: la barra in alto mostra il saldo dopo ogni movimento, da confrontare con la banca. Poi scrivi il saldo vero: l'app mostra la differenza e riparte da lì. |
| "Nello script manca la chiave: cambiala nella prima riga e ripubblica" | Nello script c'è ancora `SCRIVI-QUI-LA-TUA-CHIAVE`. Mettila, salva e pubblica una nuova versione (vedi "Aggiornare lo script"). |
| "Risposta non valida: controlla l'indirizzo dello script e che sia pubblicato per Chiunque" | In "Chi ha accesso" non c'è "Chiunque", oppure l'indirizzo non è quello `/exec`. Rifai il passo 2. |
| "Impossibile aprire il file in questo momento" durante il deployment | Sei collegato con più account Google: rifai il passo 2 in una finestra privata con un solo account. |
| "Google Drive non raggiungibile" | Manca la rete. L'app continua a funzionare e salva appena torna la rete. |
| Un titolo dice "non trovato su Google" | Il codice Google Finance non è giusto o quella borsa non è coperta. Prova un'altra borsa, o scrivi più codici separati da spazio. |
| Un prezzo automatico è molto diverso da quello della banca | Il codice punta a una borsa con un'altra valuta. Controlla la valuta del prezzo nel titolo. |
| In Comuni compare "Lo script Google è di una versione precedente" | Lo script non è la 2.1. Segui "Aggiornare lo script". |
| Eliminando un gruppo compare "Per il cestino aggiorna lo script Google alla versione 2.1" | Lo script è ancora la 2.0. Segui "Aggiornare lo script". |
| "Invito non valido o revocato" | Il link è stato revocato, oppure è stato copiato a metà. Chiedi un link nuovo. |
| Hai aperto il link di invito ma nell'app installata il gruppo non c'è | Su iPhone il link si apre in Safari. Apri Finanze dalla Home, **Comuni**, **Ho un link di invito**, e incolla il link. |
| In Comuni compare "N modifiche da salvare" | Le spese aggiunte senza rete partono quando torna la connessione. Se resta a lungo, apri l'app con la rete attiva. |
| La spesa non si salva e c'è scritto cosa manca | La divisione non torna: per importi o percentuali la somma deve fare il totale o 100%. |
| Dopo l'import da Splitwise i saldi non coincidono | Controlla di aver scelto la colonna giusta per te e per le altre persone. L'app mostra le differenze; puoi eliminare il gruppo e reimportarlo. |
| "Per questa funzione aggiorna lo script Google alla versione 1.1" | Lo script è di una versione precedente. Segui "Aggiornare lo script". |
| La schermata "Collegato! Ora i dati" compare su un Drive che dovrebbe avere già i dati | Lo script appartiene a un altro account Google, oppure `dati.json` è stato spostato o rinominato. Controlla che in **Finanze** su Drive ci sia `dati.json`. Se hai un backup, usa **Carica un dati.json**. |
| Il foglio Google non mostra un dato nuovo | In **Impostazioni** tocca **Aggiorna il foglio Google adesso**. |
| Gli importi sono tutti puntini | È attivo l'occhio in alto: toccalo per mostrarli. |
| Android dice "Questa app non può essere installata" | In Chrome cancella i dati del sito dell'app e riprova. Se succede ancora, avvisa chi gestisce l'app. |
| Con la tastiera aperta non vedi i campi o i pulsanti sotto | Scorri il pannello o la pagina: dalla 2.8 sotto la tastiera c'è lo spazio per farlo, e il campo in cui scrivi viene portato in vista. Se succede ancora, aggiorna l'app. |
| Dopo un aggiornamento vedi ancora la versione vecchia | Chiudi del tutto l'app e riaprila, anche due volte. La versione è scritta in **Impostazioni**. |

## Riferimento tecnico (per assistenti AI e per chi è curioso)

Fatti utili per aiutare qualcuno a configurare o a risolvere un problema. Non servono per l'uso normale.

- L'app è una PWA statica (HTML, CSS, JavaScript) senza server proprio. Non ha dati personali nel codice. Usa la libreria ExcelJS (in `lib/`) per leggere l'export di Money Manager e scrivere l'Excel.
- L'app chiama lo script con richieste `POST` all'indirizzo `/exec`, con corpo JSON inviato come `text/plain` (così il browser non fa la richiesta preliminare CORS). Il corpo contiene `key` (la chiave) e `action`.
- Azioni dello script con la chiave principale, per le spese comuni: `g_lista` (tutti i gruppi), `g_crea` (nuovo gruppo, anche con le voci importate), `g_op` (una modifica a un gruppo), `g_cestina` e `g_ripristina` (mettono e tolgono `cestino`, la data in cui il gruppo è finito nel cestino), `g_svuota` (elimina subito un gruppo già nel cestino), `g_elimina` (eliminazione diretta, rimasta per le app 2.0), `g_invito` (crea un codice di invito; lo restituisce una sola volta), `g_revoca`.
- Azioni per gli invitati, **senza** chiave principale: `o_leggi` e `o_op`, con `gid` (il gruppo) e `codice` (il codice di invito). Lo script calcola l'impronta SHA-256 del codice con un sale e la confronta con quelle salvate nel file del gruppo; risponde solo con quel gruppo, senza inviti né impronte. `o_op` accetta solo `voce` (aggiungi o modifica una spesa o un pagamento) ed `elimina`, e solo se l'invito ha il permesso `modifica`. Con un codice di invito tutte le altre azioni rispondono `{"error":"chiave"}`.
- Ogni modifica a un gruppo ha un `id` unico: se arriva due volte (per esempio dopo un problema di rete) conta una volta sola. Lo script controlla ogni voce: persone del gruppo, importi in centesimi interi, somma di chi ha pagato uguale alla somma delle parti, uguale al totale (le voci importate da Splitwise, segnate `imp`, devono solo avere le due somme uguali).
- Azioni dello script: `load` (legge i dati; risponde anche se il foglio va ricostruito e se l'aggiornamento serale è attivo), `save` (salva tutto il file, con controllo di versione), `sheet` (ricrea il foglio di riepilogo con le tabelle calcolate dall'app), `prezzi` (prezzi da Google Finance per una lista di codici e cambi verso l'euro), `serale` (accende o spegne l'aggiornamento serale), `backups` (elenco dei backup), `restore` (ripristino). Una richiesta `GET` all'indirizzo `/exec` risponde solo con "Il ponte Finanze è attivo." e serve come controllo.
- I prezzi si leggono scrivendo formule `GOOGLEFINANCE(codice,"price")` in un foglio nascosto `_prezzi` del foglio di riepilogo. L'aggiornamento serale è un attivatore a tempo dello script (funzione `aggiornamentoSerale`), che si può gestire anche dall'editor con `attivaAggiornamentoSerale` e `disattivaAggiornamentoSerale`.
- Risposte di errore dello script: `{"error":"chiave"}` se la chiave non corrisponde; `{"notFound":true}` se `dati.json` non esiste ancora (l'app allora propone "Inizia da zero"); `{"conflict":true,...}` se un altro dispositivo ha salvato nel frattempo (l'app unisce le modifiche da sola).
- File su Google Drive: cartella `Finanze` nella radice del Drive, con `dati.json`, il foglio `Finanze (riepilogo)`, la sottocartella `spese-comuni` (un file `<codice del gruppo>.json` per gruppo) e la sottocartella `backup` (con dentro `spese-comuni`).
- Struttura di un gruppo: `id`, `nome`, `colore`, `img` (immagine piccola, facoltativa), `valuta`, `archiviato`, `cestino` (facoltativo: data e ora in cui è finito nel cestino; con questo campo lo script rifiuta modifiche e inviti, e `g_lista` elimina i gruppi che ci sono da più di 30 giorni, dopo averne fatto una copia nei backup), `membri` (`pid`, `nome`; l'ordine decide a chi vanno i centesimi in più), `voci` (`id`, `tipo` `spesa` o `pagamento`, `desc`, `data`, `valuta`, `tot`, `pag` = chi ha pagato e quanto, `quo` = la parte di ciascuno, tutto in centesimi; facoltativi `cat`, `note`, `div` = il modo di divisione, `imp` = importata da Splitwise), `rev`, `inviti` (`id`, `perm`, `nome`, `creato`, `sale`, `hash`: mai il codice in chiaro). Il saldo di una persona è la somma di quanto ha pagato meno la somma delle sue parti.
- In `dati.json` la versione 2.0 aggiunge solo `persone` (`pid`, `nome`, `nota`, `io` per sé stessi). L'aggiunta parte una volta, solo se manca, e non cambia nient'altro.
- Il link di invito è `indirizzo dell'app#invito=<script>.<gruppo>.<codice>`: tutto dopo il `#`, quindi non arriva nei log dei server. `<script>` è la parte dell'indirizzo `/exec` tra `/s/` e `/exec`.
- Sul dispositivo l'app tiene solo l'indirizzo dello script, la chiave, alcune preferenze (per esempio gli importi nascosti e l'ordine dei gruppi), una copia dei dati e dei gruppi per funzionare offline, le modifiche ai gruppi non ancora salvate e gli inviti ricevuti. Tutte le chiavi del browser iniziano con `finanze.` (fino alla 1.3 iniziavano con `fin.`: la 2.0 le sposta da sola) e le cache del service worker con `finanze-`; l'app non legge e non cancella altro, perché sullo stesso indirizzo possono esserci altre app. "Scollega questo dispositivo" in Impostazioni cancella tutto questo.
- Struttura di `dati.json`:
  - `movimenti`: ognuno con `id`, `d` (data e ora `AAAA-MM-GGTHH:MM`), `t` (`u` uscita, `e` entrata, `g` giroconto), `c` categoria (`Giroconto` per i giroconti), `s` sottocategoria, `n` nota, `a` conto (per il giroconto: il conto da cui escono i soldi), `a2` (solo giroconto: il conto in cui entrano), `e` importo in euro; facoltativo `rif` (la voce di un gruppo da cui viene: `id del gruppo:id della voce`), facoltativo `x` (solo uscite: l'importo uscito davvero dal conto, quando è diverso dalla spesa, per esempio nelle spese di gruppo); per le valute estere anche `cur` (valuta) e `v` (importo in valuta). I giroconti non entrano in entrate, uscite e statistiche.
  - `categorie`: `u` (uscite) ed `e` (entrate), ognuna con `nome`, `colore`, `sub` (sottocategorie). `conti`: elenco dei conti.
  - `titoli` (`nome`, `breve`, `isin`, `classe`, `prezzo`, `prezzoAl`, `valuta`, `ticker`, `mantieni`), `acquisti` (`titolo`, `data`, `quote`, `prezzo`, `nota`, facoltativo `conto`), `depositi` (`nome`, `inizio`, `importo`, `tasso`, `scadenza`, `svincolabile`, facoltativi `conto`, `accredito` (`scadenza`, `anno` o `trimestre`), `intMov` (registra gli accrediti nei Movimenti) e `accreditati` (le date già registrate)), `ricorrenti` (i movimenti ricorrenti: `id`, `freq` (`settimana`, `2settimane`, `mese`, `2mesi`, `3mesi`, `6mesi`, `anno`), `inizio`, facoltativo `fine`, `ora`, `ultimo` (l'ultima data già aggiunta) e i campi del movimento: `t`, `c`, `s`, `n`, `a`, `a2`, `e`, `cur`, `v`; i movimenti che ne nascono hanno `ric` con l'id della ricorrenza), `inviti` (i gruppi a cui sei invitato: `k`, `url`, `gid`, `codice`, `io`, `arch`, `cestino`, `aggiunto`; servono a ritrovarli su tutti i tuoi dispositivi), `fondo` (`posizione`, `posizioneAl`, `versato`, `ter`, `anni`, `rendimenti`), `storico` (un punto al giorno del valore di depositi, titoli, carico, fondo, versato e liquidità).
  - `config`: nomi delle sezioni, ritenuta, bollo, tassa sulle plusvalenze, fondo di emergenza (`fondoEm`: gli id dei `conti` e dei `depositi` scelti), liquidità (`liquidi`: `id`, `nome`, `valore`; `conta`, `depositi` o `no` se non entra nella liquidità; `tasso`, `ogni`, `scadInt` e `resto` per gli interessi; per i conti che seguono i movimenti anche `base`, il momento del saldo scritto, `metodi`, i modi di pagamento collegati, e `inclusi`, gli id già compresi nel saldo scritto. Saldo = `valore` + entrate − uscite (o `x`) ± giroconti − acquisti − depositi con data da `base` in poi, esclusi gli `inclusi`), liquidità da investire, obiettivi per classe, soglia, spese mensili e mesi del fondo di emergenza, valute e cambi, data dei prezzi.
- Regole da rispettare quando si aiuta qualcuno:
  1. Non chiedere mai la chiave a voce alta in un canale pubblico e non scriverla in file che vanno sul sito.
  2. Non modificare `dati.json` a mano mentre l'app è aperta su un dispositivo: si rischia di perdere modifiche. Per correggere dati, usare l'app; per tornare indietro, usare i backup.
  3. Per aggiornare lo script usare sempre **Gestisci deployment** e **Nuova versione**, mai un nuovo deployment, e conservare la chiave.
  4. Lo script va eseguito come **Me** e con accesso **Chiunque**; altre combinazioni non funzionano con l'app.
  5. I calcoli dell'app sono indicativi: non presentarli come consulenza finanziaria.
  6. Non chiedere a un invitato la chiave principale e non scriverla nei link: agli invitati basta il link di invito.
  7. Lo script da copiare è sempre `script-google.txt` dell'app, con la chiave da scrivere al passo 1. Una copia dello script con una chiave vera non va mai pubblicata.

## Licenza

Finanze è software libero con licenza **GNU GPL versione 3** (file `LICENSE`). In parole semplici: chiunque può usarla, studiarla, modificarla e condividerla, anche modificata, ma chi distribuisce una versione modificata deve farlo con la stessa licenza e con il codice aperto. Così l'app resta disponibile per tutti. Non c'è nessuna garanzia. Le librerie di altri usate dall'app sono elencate in `TERZE-PARTI.txt`.

I tuoi dati non c'entrano con la licenza: restano tuoi e stanno solo sul tuo Google Drive.
