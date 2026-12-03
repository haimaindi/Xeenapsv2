/**
 * Bundled CSL 1.0.2 Locale & Academic Style XML Definitions
 * Deterministic zero-network, zero-AI definitions for Xeenaps CSL Machine.
 */

export type SupportedCitationStyle =
  | 'Harvard'
  | 'APA 7th Edition'
  | 'IEEE'
  | 'Chicago'
  | 'Vancouver'
  | 'MLA 9th Edition';

export type SupportedCitationLanguage =
  | 'English'
  | 'Indonesian'
  | 'French'
  | 'German'
  | 'Dutch';

export const CITATION_STYLE_OPTIONS: SupportedCitationStyle[] = [
  'Harvard',
  'APA 7th Edition',
  'IEEE',
  'Chicago',
  'Vancouver',
  'MLA 9th Edition',
];

export const CITATION_LANGUAGE_OPTIONS: SupportedCitationLanguage[] = [
  'English',
  'Indonesian',
  'French',
  'German',
  'Dutch',
];

export const LANGUAGE_TO_LOCALE: Record<SupportedCitationLanguage, string> = {
  English: 'en-US',
  Indonesian: 'id-ID',
  French: 'fr-FR',
  German: 'de-DE',
  Dutch: 'nl-NL',
};

const buildLocaleXml = (
  xmlLang: string,
  terms: {
    and: string;
    etAl: string;
    retrieved: string;
    from: string;
    availableAt: string;
    accessed: string;
    inTerm: string;
    volumeShort: string;
    issueShort: string;
    pageShort: string;
    pagePlural: string;
    editionShort: string;
    anonymous: string;
    noDate: string;
    openQuote: string;
    closeQuote: string;
    openInnerQuote: string;
    closeInnerQuote: string;
    months: [string, string, string, string, string, string, string, string, string, string, string, string];
  }
): string => `<?xml version="1.0" encoding="utf-8"?>
<locale xmlns="http://purl.org/net/xbiblio/csl" version="1.0" xml:lang="${xmlLang}">
  <info>
    <rights license="http://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</rights>
  </info>
  <style-options punctuation-in-quote="false"/>
  <date form="text">
    <date-part name="month" suffix=" "/>
    <date-part name="day" suffix=", "/>
    <date-part name="year"/>
  </date>
  <date form="numeric">
    <date-part name="year"/>
    <date-part name="month" form="numeric-leading-zeros" prefix="-"/>
    <date-part name="day" form="numeric-leading-zeros" prefix="-"/>
  </date>
  <terms>
    <term name="and">${terms.and}</term>
    <term name="and" form="symbol">&amp;</term>
    <term name="et-al">${terms.etAl}</term>
    <term name="retrieved">${terms.retrieved}</term>
    <term name="from">${terms.from}</term>
    <term name="available at">${terms.availableAt}</term>
    <term name="accessed">${terms.accessed}</term>
    <term name="in">${terms.inTerm}</term>
    <term name="no date" form="short">${terms.noDate}</term>
    <term name="no date">${terms.noDate}</term>
    <term name="anonymous" form="short">${terms.anonymous}</term>
    <term name="open-quote">${terms.openQuote}</term>
    <term name="close-quote">${terms.closeQuote}</term>
    <term name="open-inner-quote">${terms.openInnerQuote}</term>
    <term name="close-inner-quote">${terms.closeInnerQuote}</term>
    <term name="page-range-delimiter">&#8211;</term>
    <term name="volume" form="short">
      <single>${terms.volumeShort}</single>
      <multiple>${terms.volumeShort}</multiple>
    </term>
    <term name="issue" form="short">
      <single>${terms.issueShort}</single>
      <multiple>${terms.issueShort}</multiple>
    </term>
    <term name="page" form="short">
      <single>${terms.pageShort}</single>
      <multiple>${terms.pagePlural}</multiple>
    </term>
    <term name="edition" form="short">${terms.editionShort}</term>
    <term name="month-01">${terms.months[0]}</term>
    <term name="month-02">${terms.months[1]}</term>
    <term name="month-03">${terms.months[2]}</term>
    <term name="month-04">${terms.months[3]}</term>
    <term name="month-05">${terms.months[4]}</term>
    <term name="month-06">${terms.months[5]}</term>
    <term name="month-07">${terms.months[6]}</term>
    <term name="month-08">${terms.months[7]}</term>
    <term name="month-09">${terms.months[8]}</term>
    <term name="month-10">${terms.months[9]}</term>
    <term name="month-11">${terms.months[10]}</term>
    <term name="month-12">${terms.months[11]}</term>
  </terms>
</locale>`;

export const CSL_LOCALES: Record<string, string> = {
  'en-US': buildLocaleXml('en-US', {
    and: 'and',
    etAl: 'et al.',
    retrieved: 'retrieved',
    from: 'from',
    availableAt: 'Available at:',
    accessed: 'Accessed',
    inTerm: 'In',
    volumeShort: 'vol.',
    issueShort: 'no.',
    pageShort: 'p.',
    pagePlural: 'pp.',
    editionShort: 'edn.',
    anonymous: 'Anon.',
    noDate: 'n.d.',
    openQuote: '&#8220;',
    closeQuote: '&#8221;',
    openInnerQuote: '&#8216;',
    closeInnerQuote: '&#8217;',
    months: [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ],
  }),
  'id-ID': buildLocaleXml('id-ID', {
    and: 'dan',
    etAl: 'dkk.',
    retrieved: 'diakses',
    from: 'dari',
    availableAt: 'Tersedia di:',
    accessed: 'Diakses',
    inTerm: 'Dalam',
    volumeShort: 'vol.',
    issueShort: 'no.',
    pageShort: 'hlm.',
    pagePlural: 'hlm.',
    editionShort: 'ed.',
    anonymous: 'Anon.',
    noDate: 't.t.',
    openQuote: '&#8220;',
    closeQuote: '&#8221;',
    openInnerQuote: '&#8216;',
    closeInnerQuote: '&#8217;',
    months: [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ],
  }),
  'fr-FR': buildLocaleXml('fr-FR', {
    and: 'et',
    etAl: 'et al.',
    retrieved: 'consulté',
    from: 'sur',
    availableAt: 'Disponible à :',
    accessed: 'Consulté le',
    inTerm: 'Dans',
    volumeShort: 'vol.',
    issueShort: 'n°',
    pageShort: 'p.',
    pagePlural: 'p.',
    editionShort: 'éd.',
    anonymous: 'Anon.',
    noDate: 's.d.',
    openQuote: '&#171;&#160;',
    closeQuote: '&#160;&#187;',
    openInnerQuote: '&#8220;',
    closeInnerQuote: '&#8221;',
    months: [
      'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
      'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
    ],
  }),
  'de-DE': buildLocaleXml('de-DE', {
    and: 'und',
    etAl: 'et al.',
    retrieved: 'abgerufen',
    from: 'von',
    availableAt: 'Verfügbar unter:',
    accessed: 'Zugegriffen am',
    inTerm: 'In',
    volumeShort: 'Bd.',
    issueShort: 'Nr.',
    pageShort: 'S.',
    pagePlural: 'S.',
    editionShort: 'Aufl.',
    anonymous: 'Anon.',
    noDate: 'o. J.',
    openQuote: '&#8222;',
    closeQuote: '&#8220;',
    openInnerQuote: '&#8218;',
    closeInnerQuote: '&#8216;',
    months: [
      'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
    ],
  }),
  'nl-NL': buildLocaleXml('nl-NL', {
    and: 'en',
    etAl: 'et al.',
    retrieved: 'geraadpleegd',
    from: 'van',
    availableAt: 'Beschikbaar op:',
    accessed: 'Geraadpleegd op',
    inTerm: 'In',
    volumeShort: 'jg.',
    issueShort: 'nr.',
    pageShort: 'p.',
    pagePlural: 'pp.',
    editionShort: 'dr.',
    anonymous: 'Anon.',
    noDate: 'z.d.',
    openQuote: '&#8220;',
    closeQuote: '&#8221;',
    openInnerQuote: '&#8216;',
    closeInnerQuote: '&#8217;',
    months: [
      'januari', 'februari', 'maart', 'april', 'mei', 'juni',
      'juli', 'augustus', 'september', 'oktober', 'november', 'december',
    ],
  }),
};

const APA_STYLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="never">
  <info>
    <title>APA 7th Edition</title>
    <id>http://www.zotero.org/styles/apa</id>
  </info>
  <macro name="author-bib">
    <names variable="author">
      <name name-as-sort-order="all" and="symbol" sort-separator=", " initialize-with=". " delimiter=", " delimiter-precedes-last="always"/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="author-short">
    <names variable="author">
      <name form="short" and="symbol" delimiter=", " initialize-with=". "/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short"/>
      </else>
    </choose>
  </macro>
  <macro name="container">
    <choose>
      <if type="article-journal article-magazine article-newspaper" match="any">
        <group delimiter=", ">
          <text variable="container-title" font-style="italic"/>
          <group>
            <text variable="volume" font-style="italic"/>
            <text variable="issue" prefix="(" suffix=")"/>
          </group>
          <text variable="page"/>
        </group>
      </if>
      <else-if type="chapter paper-conference" match="any">
        <group delimiter=". ">
          <group delimiter=", ">
            <text variable="container-title" font-style="italic"/>
            <text variable="page" prefix="pp. "/>
          </group>
          <text variable="publisher"/>
        </group>
      </else-if>
      <else>
        <text variable="publisher"/>
      </else>
    </choose>
  </macro>
  <macro name="access">
    <choose>
      <if variable="DOI">
        <text variable="DOI" prefix="https://doi.org/"/>
      </if>
      <else-if variable="URL">
        <text variable="URL"/>
      </else-if>
    </choose>
  </macro>
  <citation et-al-min="3" et-al-use-first="1" disambiguate-add-year-suffix="true" collapse="year">
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=", ">
        <text macro="author-short"/>
        <text macro="issued"/>
      </group>
    </layout>
  </citation>
  <bibliography et-al-min="21" et-al-use-first="19" entry-spacing="0" line-spacing="2" hanging-indent="true">
    <layout>
      <group delimiter=". " suffix=".">
        <group delimiter=" ">
          <text macro="author-bib"/>
          <text macro="issued" prefix="(" suffix=")"/>
        </group>
        <choose>
          <if type="book report thesis webpage" match="any">
            <text variable="title" font-style="italic"/>
          </if>
          <else>
            <text variable="title"/>
          </else>
        </choose>
        <text macro="container"/>
      </group>
      <text macro="access" prefix=" "/>
    </layout>
  </bibliography>
</style>`;

const HARVARD_STYLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info>
    <title>Harvard</title>
    <id>http://www.zotero.org/styles/harvard-cite-them-right</id>
  </info>
  <macro name="author-bib">
    <names variable="author">
      <name name-as-sort-order="all" and="text" sort-separator=", " initialize-with="." delimiter=", " delimiter-precedes-last="never"/>
      <et-al font-style="italic"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="author-short">
    <names variable="author">
      <name form="short" and="text" delimiter=", " delimiter-precedes-last="never" initialize-with=". "/>
      <et-al font-style="italic"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short"/>
      </else>
    </choose>
  </macro>
  <macro name="container">
    <choose>
      <if type="article-journal article-magazine article-newspaper" match="any">
        <group delimiter=", ">
          <text variable="container-title" font-style="italic"/>
          <group>
            <text variable="volume"/>
            <text variable="issue" prefix="(" suffix=")"/>
          </group>
          <text variable="page" prefix="pp. "/>
        </group>
      </if>
      <else-if type="chapter paper-conference" match="any">
        <group delimiter=", ">
          <group delimiter=": ">
            <text term="in" text-case="lowercase"/>
            <text variable="container-title" font-style="italic"/>
          </group>
          <text variable="publisher"/>
          <text variable="page" prefix="pp. "/>
        </group>
      </else-if>
      <else>
        <text variable="publisher"/>
      </else>
    </choose>
  </macro>
  <macro name="access">
    <choose>
      <if variable="DOI">
        <text variable="DOI" prefix="doi: "/>
      </if>
      <else-if variable="URL">
        <group delimiter=" ">
          <text term="available at"/>
          <text variable="URL"/>
        </group>
      </else-if>
    </choose>
  </macro>
  <citation et-al-min="4" et-al-use-first="1" disambiguate-add-year-suffix="true" collapse="year">
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=", ">
        <text macro="author-short"/>
        <text macro="issued"/>
      </group>
    </layout>
  </citation>
  <bibliography et-al-min="4" et-al-use-first="1" entry-spacing="0" hanging-indent="true">
    <layout>
      <group delimiter=" " suffix=".">
        <text macro="author-bib"/>
        <text macro="issued" prefix="(" suffix=")"/>
        <choose>
          <if type="book report thesis webpage" match="any">
            <text variable="title" font-style="italic" suffix="."/>
          </if>
          <else>
            <text variable="title" quotes="true" suffix=","/>
          </else>
        </choose>
        <text macro="container"/>
      </group>
      <text macro="access" prefix=" "/>
    </layout>
  </bibliography>
</style>`;

const IEEE_STYLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info>
    <title>IEEE</title>
    <id>http://www.zotero.org/styles/ieee</id>
  </info>
  <macro name="author">
    <names variable="author">
      <name initialize-with=". " delimiter=", " and="text" delimiter-precedes-last="always"/>
      <et-al font-style="italic"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short"/>
      </else>
    </choose>
  </macro>
  <citation collapse="citation-number">
    <layout prefix="[" suffix="]" delimiter=", ">
      <text variable="citation-number"/>
    </layout>
  </citation>
  <bibliography entry-spacing="0" second-field-align="flush">
    <layout>
      <text variable="citation-number" prefix="[" suffix="] "/>
      <group delimiter=", " suffix=".">
        <text macro="author"/>
        <choose>
          <if type="book report thesis webpage" match="any">
            <text variable="title" font-style="italic"/>
          </if>
          <else>
            <text variable="title" quotes="true"/>
          </else>
        </choose>
        <choose>
          <if type="article-journal article-magazine article-newspaper" match="any">
            <text variable="container-title" font-style="italic"/>
            <text variable="volume" prefix="vol. "/>
            <text variable="issue" prefix="no. "/>
            <text variable="page" prefix="pp. "/>
          </if>
          <else-if type="chapter paper-conference" match="any">
            <group delimiter=" ">
              <text term="in" text-case="lowercase"/>
              <text variable="container-title" font-style="italic"/>
            </group>
            <text variable="publisher"/>
            <text variable="page" prefix="pp. "/>
          </else-if>
          <else>
            <text variable="publisher"/>
          </else>
        </choose>
        <text macro="issued"/>
      </group>
      <choose>
        <if variable="DOI">
          <text variable="DOI" prefix=" doi: " suffix="."/>
        </if>
        <else-if variable="URL">
          <text variable="URL" prefix=" Available: "/>
        </else-if>
      </choose>
    </layout>
  </bibliography>
</style>`;

const CHICAGO_STYLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info>
    <title>Chicago Author-Date</title>
    <id>http://www.zotero.org/styles/chicago-author-date</id>
  </info>
  <macro name="author-bib">
    <names variable="author">
      <name name-as-sort-order="first" and="text" sort-separator=", " delimiter=", " delimiter-precedes-last="always"/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="author-short">
    <names variable="author">
      <name form="short" and="text" delimiter=", " initialize-with=". "/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short"/>
      </else>
    </choose>
  </macro>
  <citation et-al-min="4" et-al-use-first="1" disambiguate-add-year-suffix="true" collapse="year">
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=" ">
        <text macro="author-short"/>
        <text macro="issued"/>
      </group>
    </layout>
  </citation>
  <bibliography et-al-min="11" et-al-use-first="7" entry-spacing="0" hanging-indent="true">
    <layout>
      <group delimiter=". " suffix=".">
        <text macro="author-bib"/>
        <text macro="issued"/>
        <choose>
          <if type="book report thesis webpage" match="any">
            <text variable="title" font-style="italic"/>
          </if>
          <else>
            <text variable="title" quotes="true"/>
          </else>
        </choose>
        <choose>
          <if type="article-journal article-magazine article-newspaper" match="any">
            <group delimiter=" ">
              <text variable="container-title" font-style="italic"/>
              <group delimiter=": ">
                <group>
                  <text variable="volume"/>
                  <text variable="issue" prefix=", no. "/>
                </group>
                <text variable="page"/>
              </group>
            </group>
          </if>
          <else-if type="chapter paper-conference" match="any">
            <group delimiter=", ">
              <group delimiter=" ">
                <text term="in" text-case="capitalize-first"/>
                <text variable="container-title" font-style="italic"/>
              </group>
              <text variable="page"/>
              <text variable="publisher"/>
            </group>
          </else-if>
          <else>
            <text variable="publisher"/>
          </else>
        </choose>
      </group>
      <choose>
        <if variable="DOI">
          <text variable="DOI" prefix=" https://doi.org/" suffix="."/>
        </if>
        <else-if variable="URL">
          <text variable="URL" prefix=" " suffix="."/>
        </else-if>
      </choose>
    </layout>
  </bibliography>
</style>`;

const VANCOUVER_STYLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info>
    <title>Vancouver</title>
    <id>http://www.zotero.org/styles/vancouver</id>
  </info>
  <macro name="author">
    <names variable="author">
      <name sort-separator=" " initialize-with="" name-as-sort-order="all" delimiter=", " delimiter-precedes-last="always"/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short"/>
      </else>
    </choose>
  </macro>
  <citation collapse="citation-number">
    <layout prefix="(" suffix=")" delimiter=",">
      <text variable="citation-number"/>
    </layout>
  </citation>
  <bibliography et-al-min="7" et-al-use-first="6" second-field-align="flush">
    <layout>
      <text variable="citation-number" suffix=". "/>
      <group delimiter=". " suffix=".">
        <text macro="author"/>
        <text variable="title"/>
        <choose>
          <if type="article-journal article-magazine article-newspaper" match="any">
            <group>
              <text variable="container-title" suffix=". "/>
              <text macro="issued"/>
              <text variable="volume" prefix=";"/>
              <text variable="issue" prefix="(" suffix=")"/>
              <text variable="page" prefix=":"/>
            </group>
          </if>
          <else-if type="chapter paper-conference" match="any">
            <group delimiter=". ">
              <group delimiter=": ">
                <text term="in" text-case="capitalize-first"/>
                <text variable="container-title"/>
              </group>
              <group delimiter="; ">
                <text variable="publisher"/>
                <text macro="issued"/>
              </group>
              <text variable="page" prefix="p. "/>
            </group>
          </else-if>
          <else>
            <group delimiter="; ">
              <text variable="publisher"/>
              <text macro="issued"/>
            </group>
          </else>
        </choose>
      </group>
      <choose>
        <if variable="DOI">
          <text variable="DOI" prefix=" doi: "/>
        </if>
        <else-if variable="URL">
          <text variable="URL" prefix=" Available from: "/>
        </else-if>
      </choose>
    </layout>
  </bibliography>
</style>`;

const MLA_STYLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info>
    <title>MLA 9th Edition</title>
    <id>http://www.zotero.org/styles/modern-language-association</id>
  </info>
  <macro name="author-bib">
    <names variable="author">
      <name name-as-sort-order="first" and="text" delimiter-precedes-last="always" delimiter-precedes-et-al="always" initialize="false"/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title"/>
      </substitute>
    </names>
  </macro>
  <macro name="author-short">
    <names variable="author">
      <name form="short" and="text" delimiter-precedes-last="never"/>
      <et-al term="et-al"/>
      <substitute>
        <names variable="editor"/>
        <text variable="title" form="short"/>
      </substitute>
    </names>
  </macro>
  <macro name="issued">
    <choose>
      <if variable="issued">
        <date variable="issued">
          <date-part name="year"/>
        </date>
      </if>
      <else>
        <text term="no date" form="short"/>
      </else>
    </choose>
  </macro>
  <citation et-al-min="3" et-al-use-first="1">
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=" ">
        <text macro="author-short"/>
        <text variable="page"/>
      </group>
    </layout>
  </citation>
  <bibliography et-al-min="3" et-al-use-first="1" hanging-indent="true">
    <layout>
      <group delimiter=". " suffix=".">
        <text macro="author-bib"/>
        <choose>
          <if type="book report thesis webpage" match="any">
            <text variable="title" font-style="italic"/>
          </if>
          <else>
            <text variable="title" quotes="true"/>
          </else>
        </choose>
        <choose>
          <if type="article-journal article-magazine article-newspaper" match="any">
            <group delimiter=", ">
              <text variable="container-title" font-style="italic"/>
              <text variable="volume" prefix="vol. "/>
              <text variable="issue" prefix="no. "/>
              <text macro="issued"/>
              <text variable="page" prefix="pp. "/>
            </group>
          </if>
          <else-if type="chapter paper-conference" match="any">
            <group delimiter=", ">
              <text variable="container-title" font-style="italic"/>
              <text variable="publisher"/>
              <text macro="issued"/>
              <text variable="page" prefix="pp. "/>
            </group>
          </else-if>
          <else>
            <group delimiter=", ">
              <text variable="publisher"/>
              <text macro="issued"/>
            </group>
          </else>
        </choose>
      </group>
      <choose>
        <if variable="DOI">
          <text variable="DOI" prefix=" https://doi.org/" suffix="."/>
        </if>
        <else-if variable="URL">
          <text variable="URL" prefix=" " suffix="."/>
        </else-if>
      </choose>
    </layout>
  </bibliography>
</style>`;

export const CSL_STYLES: Record<SupportedCitationStyle, string> = {
  'Harvard': HARVARD_STYLE_XML,
  'APA 7th Edition': APA_STYLE_XML,
  'IEEE': IEEE_STYLE_XML,
  'Chicago': CHICAGO_STYLE_XML,
  'Vancouver': VANCOUVER_STYLE_XML,
  'MLA 9th Edition': MLA_STYLE_XML,
};
