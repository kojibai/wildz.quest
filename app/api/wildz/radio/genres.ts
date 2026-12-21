// Published primary genres from https://itunes.apple.com/lookup?id=1493725479&entity=album&limit=200
// Key by release ID. Different releases with the same title can have different
// genres. There is no metadata lookup in the playback path.
const releases=new Map<string,string>();
function label(genre:string,...ids:string[]){
  for(const id of ids)releases.set(id,genre);
}
label("R&B/Soul","1872411520","1872350920","1852713986","1842769870","1872356351","1872370868",
  "1851830807","1819640672","1872355172","1872343911","1872323899","1842668813");
label("Alternative","1560097923","1560128828","1560102989");
label("Pop","1776448156","1582442911","1569458584","1783740981");
label("Indie Pop","1572948757");
label("Hip-Hop/Rap","1842769989","1847545015","1842769153","1854777883","1850559581");
label("Soul","1837261589","1824101703","1836636365","1831153531","1819372554");
label("Afro House","1784026956","1784024383");
label("Electronic","1852456801","1838780271","1820808946","1593199424");
label("Healing","1829317156");
label("Christian Rap","1839673790");
label("Worldbeat","1813506224");

// These originals link to the song ID of a published single.
const singles=new Set(["1872347430","1872335677","1872355388","1872344890","1872344247","1872471680"]);
export function releaseGenre(row:{collection?:string;albumTrack?:{collection?:string};aliases?:{id:string}[]}){
  const genre=releases.get(row.collection??row.albumTrack?.collection??"");
  if(genre)return genre;
  if(Array.isArray(row.aliases) && row.aliases.some(alias=>singles.has(alias?.id)))return "R&B/Soul";
}
