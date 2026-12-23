'use strict';

// Which pool a node belongs to. "国内" means mainland China; Hong Kong, Macau
// and Taiwan are counted as 境外/国外 here, which is how the UI labels them.

const EXCLUDE = /(?:香港|澳门|澳門|台湾|台灣|臺灣|🇭🇰|🇲🇴|🇹🇼|Hong ?Kong|Macau|Macao|Taiwan|\bHK\b|\bMO\b|\bTW\b)/i;

const CN_FLAG = /🇨🇳/;
const CN_WORDS = /(?:中国|中國|大陆|大陸|回国|回國|内地|內地|Mainland|\bCN\b|\bCHN\b|China(?! ?(?:HK|Taiwan|Hong)))/i;
const CN_CITIES = /(?:北京|上海|广州|廣州|深圳|杭州|成都|重庆|重慶|南京|武汉|武漢|西安|天津|苏州|蘇州|青岛|青島|厦门|廈門|福州|长沙|長沙|郑州|鄭州|合肥|昆明|大连|大連|沈阳|瀋陽|哈尔滨|哈爾濱|济南|濟南|南昌|贵阳|貴陽|南宁|南寧|海口|兰州|蘭州|太原|石家庄|石家莊|呼和浩特|乌鲁木齐|烏魯木齊|拉萨|拉薩|银川|銀川|西宁|西寧|无锡|無錫|宁波|寧波|东莞|東莞|佛山|珠海|温州|溫州|常州|徐州|烟台|煙台|洛阳|洛陽)/;

function regionOf(name) {
  const s = String(name || '');
  if (EXCLUDE.test(s)) return 'intl';
  if (CN_FLAG.test(s) || CN_WORDS.test(s) || CN_CITIES.test(s)) return 'cn';
  return 'intl';
}

const MARKER = /(?:香港|澳门|澳門|台湾|台灣|臺灣|日本|韩国|韓國|新加坡|美国|美國|英国|英國|德国|德國|法国|法國|荷兰|荷蘭|加拿大|澳大利亚|澳洲|马来|馬來|泰国|泰國|越南|菲律宾|菲律賓|印度|土耳其|俄罗斯|俄羅斯|巴西|阿根廷|\bHK\b|\bTW\b|\bJP\b|\bKR\b|\bSG\b|\bUS\b|\bUK\b|\bDE\b|\bFR\b|\bNL\b|\bCA\b|\bAU\b|Hong ?Kong|Taiwan|Japan|Korea|Singapore|United States|America|Germany|France|Netherlands|Canada|Australia|Malaysia|Thailand|Vietnam|Philippines|India|Turkey|Russia|Brazil|[\u{1F1E6}-\u{1F1FF}]{2})/iu;

function hasRegionMarker(name) {
  return MARKER.test(String(name || ''));
}

function isDomestic(name) {
  return regionOf(name) === 'cn';
}

module.exports = { regionOf, isDomestic, hasRegionMarker };