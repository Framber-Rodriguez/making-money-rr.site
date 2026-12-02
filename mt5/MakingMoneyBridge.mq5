//+------------------------------------------------------------------+
//| MakingMoneyBridge.mq5                                            |
//| Sends your broker's live prices from MT5 to your Making Money    |
//| page. Read-only: it never opens, changes or closes trades.       |
//|                                                                  |
//| Setup:                                                           |
//| 1. Tools > Options > Expert Advisors: tick "Allow WebRequest for |
//|    listed URL" and add your Supabase address (the part before    |
//|    the first | in the connection code), e.g.                     |
//|    https://xxxx.supabase.co                                      |
//| 2. Attach this EA to any chart (e.g. XAUUSD) and paste the       |
//|    connection code from the page (Menu > Data connection).       |
//| 3. Every symbol in Market Watch is sent (up to MaxSymbols).      |
//+------------------------------------------------------------------+
#property copyright "Making Money"
#property version   "1.00"

input string ConnectionCode = "";   // Connection code from the Making Money page
input string Symbols        = "";   // Optional: comma list (empty = all Market Watch symbols)
input int    MaxSymbols     = 40;   // Upper limit of symbols sent
input int    HistoryBars    = 600;  // Candles sent per timeframe at start

string   g_url, g_anon, g_key, g_headers;
string   g_syms[];
double   g_lastBid[];
datetime g_lastBar[][5];
int      g_historyNext = 0;
int      g_beat = 0;
long     g_offset = 0;
int      g_fails = 0;
ENUM_TIMEFRAMES g_tf[5]  = {PERIOD_M1, PERIOD_M5, PERIOD_M15, PERIOD_M30, PERIOD_H1};
int             g_min[5] = {1, 5, 15, 30, 60};

int OnInit()
{
   string parts[];
   string code = ConnectionCode;
   StringTrimLeft(code); StringTrimRight(code);
   if(StringSplit(code, '|', parts) != 3 || StringLen(parts[2]) < 24)
   {
      Alert("Making Money Bridge: paste the connection code from the page (Menu > Data connection).");
      return(INIT_PARAMETERS_INCORRECT);
   }
   g_url  = parts[0];
   g_anon = parts[1];
   g_key  = parts[2];
   g_headers = "Content-Type: application/json\r\napikey: " + g_anon + "\r\n";
   if(StringFind(g_anon, "eyJ") == 0) g_headers += "Authorization: Bearer " + g_anon + "\r\n";
   LoadSymbols();
   EventSetMillisecondTimer(1000);
   Comment("Making Money Bridge: connecting...");
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   Comment("");
}

void LoadSymbols()
{
   ArrayResize(g_syms, 0);
   if(StringLen(Symbols) > 0)
   {
      string list[];
      int n = StringSplit(Symbols, ',', list);
      for(int i = 0; i < n && ArraySize(g_syms) < MaxSymbols; i++)
      {
         string s = list[i];
         StringTrimLeft(s); StringTrimRight(s);
         if(s != "" && SymbolSelect(s, true)) AddSymbol(s);
      }
   }
   else
   {
      AddSymbol(_Symbol);
      int total = SymbolsTotal(true);
      for(int i = 0; i < total && ArraySize(g_syms) < MaxSymbols; i++) AddSymbol(SymbolName(i, true));
   }
   int n = ArraySize(g_syms);
   ArrayResize(g_lastBid, n);
   ArrayResize(g_lastBar, n);
   for(int i = 0; i < n; i++)
   {
      g_lastBid[i] = 0;
      for(int k = 0; k < 5; k++) g_lastBar[i][k] = 0;
   }
   g_historyNext = 0;
}

void AddSymbol(string s)
{
   for(int i = 0; i < ArraySize(g_syms); i++) if(g_syms[i] == s) return;
   int n = ArraySize(g_syms);
   ArrayResize(g_syms, n + 1);
   g_syms[n] = s;
}

// Broker server time -> UTC, rounded to 15 minutes.
void UpdateOffset()
{
   long off = (long)(TimeTradeServer() - TimeGMT());
   g_offset = (long)MathRound(off / 900.0) * 900;
}

string Esc(string s)
{
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   return s;
}

string TickJson(int i)
{
   MqlTick t;
   string s = g_syms[i];
   if(!SymbolInfoTick(s, t) || t.bid <= 0) return "";
   int d = (int)SymbolInfoInteger(s, SYMBOL_DIGITS);
   double ask = t.ask > 0 ? t.ask : t.bid;
   long ms = (long)t.time_msc - g_offset * 1000;
   g_lastBid[i] = t.bid;
   return "{\"s\":\"" + Esc(s) + "\",\"b\":" + DoubleToString(t.bid, d) + ",\"a\":" + DoubleToString(ask, d) +
          ",\"t\":" + IntegerToString(ms) + ",\"d\":" + IntegerToString(d) + "}";
}

string BarsJson(int i, int k, int count)
{
   MqlRates r[];
   string s = g_syms[i];
   int got = CopyRates(s, g_tf[k], 0, count, r);
   if(got <= 0) return "";
   int d = (int)SymbolInfoInteger(s, SYMBOL_DIGITS);
   string out = "";
   for(int j = 0; j < got; j++)
   {
      long ms = ((long)r[j].time - g_offset) * 1000;
      if(out != "") out += ",";
      out += "{\"s\":\"" + Esc(s) + "\",\"f\":" + IntegerToString(g_min[k]) + ",\"t\":" + IntegerToString(ms) +
             ",\"o\":" + DoubleToString(r[j].open, d) + ",\"h\":" + DoubleToString(r[j].high, d) +
             ",\"l\":" + DoubleToString(r[j].low, d) + ",\"c\":" + DoubleToString(r[j].close, d) +
             ",\"v\":" + IntegerToString((long)r[j].tick_volume) + "}";
   }
   g_lastBar[i][k] = r[got - 1].time;
   return out;
}

bool Push(string ticks, string bars)
{
   string body = "{\"p_key\":\"" + Esc(g_key) + "\",\"p_ticks\":[" + ticks + "],\"p_bars\":[" + bars + "]}";
   char data[], result[];
   string resultHeaders;
   int len = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0) ArrayResize(data, len - 1);   // drop the terminating zero
   ResetLastError();
   int code = WebRequest("POST", g_url + "/rest/v1/rpc/mm_mt5_push", g_headers, 15000, data, result, resultHeaders);
   if(code == -1)
   {
      int err = GetLastError();
      g_fails++;
      if(err == 4014)
         Comment("Making Money Bridge: allow WebRequest for ", g_url, "\nTools > Options > Expert Advisors");
      else
         Comment("Making Money Bridge: network error ", err, " - retrying");
      return false;
   }
   if(code < 200 || code >= 300)
   {
      g_fails++;
      Comment("Making Money Bridge: server answered ", code, "\n", CharArrayToString(result, 0, MathMin(ArraySize(result), 300), CP_UTF8));
      return false;
   }
   g_fails = 0;
   return true;
}

void OnTimer()
{
   int n = ArraySize(g_syms);
   if(n == 0) return;
   UpdateOffset();
   g_beat++;
   bool heartbeat = (g_beat % 5 == 0);

   // 1) Start-up history: one symbol per second, all five timeframes.
   if(g_historyNext < n)
   {
      int i = g_historyNext;
      string tick = TickJson(i);
      string bars = "";
      for(int k = 0; k < 5; k++)
      {
         string b = BarsJson(i, k, HistoryBars);
         if(b != "") bars += (bars == "" ? "" : ",") + b;
      }
      if(tick != "" && Push(tick, bars)) g_historyNext++;
      else if(tick == "") g_historyNext++;   // no prices for this symbol (market closed / not available)
      Comment("Making Money Bridge: sending history ", g_historyNext, "/", n);
      return;
   }

   // 2) Live prices (changed symbols every second, all symbols every 5 s) + new candles.
   string ticks = "", bars = "";
   int sent = 0;
   for(int i = 0; i < n; i++)
   {
      MqlTick t;
      if(!SymbolInfoTick(g_syms[i], t)) continue;
      if(heartbeat || t.bid != g_lastBid[i])
      {
         string tj = TickJson(i);
         if(tj != "") { ticks += (ticks == "" ? "" : ",") + tj; sent++; }
      }
      for(int k = 0; k < 5; k++)
      {
         datetime cur = iTime(g_syms[i], g_tf[k], 0);
         if(cur != 0 && cur != g_lastBar[i][k])
         {
            string b = BarsJson(i, k, 3);
            if(b != "") bars += (bars == "" ? "" : ",") + b;
         }
      }
   }
   if(ticks == "" && bars == "") return;
   if(Push(ticks, bars))
      Comment("Making Money Bridge: LIVE - ", n, " symbols - ", TimeToString(TimeLocal(), TIME_SECONDS));
}
//+------------------------------------------------------------------+
