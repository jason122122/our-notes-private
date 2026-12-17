"""Build both independent Pages entry points. Python 3.9+, standard library only."""
import argparse
import json
from pathlib import Path
from datetime import datetime

ROOT=Path(__file__).resolve().parent

def read(name):
    return (ROOT/name).read_text(encoding='utf-8')

def js(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')

def catalog():
    tables={k:{} for k in ('SONGS','MISSIONS','EXPORT_CHART_LEVELS','EXPORT_BGM_SECONDS','EXPORT_REF_SECONDS','SONG_RELEASE_MS')}
    for row in json.loads(read('catalog.json')):
        key=row['id']
        if not isinstance(key,int) or key in tables['SONGS'] or not row['title'] or row['band'] not in range(7):
            raise ValueError(f'Invalid or duplicate song {key}')
        tables['SONGS'][key]=[row['title'],row['band'],row['art']]
        if row.get('levels') is not None:
            if len(row['levels'])!=4 or not all(isinstance(x,(int,float)) and x>0 for x in row['levels']):
                raise ValueError(f'Invalid chart levels for {key}')
            tables['EXPORT_CHART_LEVELS'][key]=row['levels']
        if row.get('seconds') is not None:
            if row['seconds']<=0 or row['timing'] not in ('bgm','reference'):
                raise ValueError(f'Invalid duration for {key}')
            tables['EXPORT_BGM_SECONDS' if row['timing']=='bgm' else 'EXPORT_REF_SECONDS'][key]=row['seconds']
        mission=row.get('mission')
        if mission is not None:
            if mission in tables['MISSIONS'] or not 950000000<mission<960000000:
                raise ValueError(f'Invalid or duplicate mission {mission}')
            tables['MISSIONS'][mission]=key
        if row.get('released'):
            released=datetime.fromisoformat(row['released'])
            if not released.tzinfo:
                raise ValueError(f'Release needs a UTC offset for {key}')
            tables['SONG_RELEASE_MS'][key]=int(released.timestamp()*1000)
    return '\n'.join('const '+key+'='+js(value)+';' for key,value in tables.items())

def build(edition):
    engine=read('engine.js').replace('@@PRIVATE@@',js(edition=='private')).replace('@@CATALOG@@',catalog()).replace('@@REPORT@@',js(read('report.html')))
    if '</script' in engine.lower() or '@@' in engine:
        raise ValueError('Unsafe or unresolved engine marker')
    result=read(edition+'.html').replace('@@SHELL_CSS@@',read('shell.css')).replace('@@ENGINE@@',engine)
    if result.count('__PLAYER_DATA__')!=2 or result.count('const SONGS=')!=1:
        raise ValueError('Incomplete template')
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=ROOT.parent/'dist')
    args=parser.parse_args()
    for edition in ('public','private'):
        output=args.out/edition/'index.html'
        output.parent.mkdir(parents=True,exist_ok=True)
        output.write_text(build(edition),encoding='utf-8')
        print(output)
