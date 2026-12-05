# Usage: python3 scripts/gen-ig-samples.py sample-data/instagram sample-data/instagram-jordan.avery-2026-12-05-aB3xK9Qz.zip
# Then mirror sample-data/ to public/samples/. Everything here is FAKE.
# Generates FAKE Instagram closeness files for the sample uploader Jordan Avery. Deterministic.
import json, os, random, sys
root = sys.argv[1]
rnd = random.Random(20261205)
ME = 'Jordan Avery'
def moj(s): return s.encode('utf-8').decode('latin-1')  # Meta-style mojibake
def dump(rel, obj):
    p = os.path.join(root, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w') as f: json.dump(obj, f, indent=2, ensure_ascii=True); f.write('\n')
DAY = 86400
END = 1796428800 - 86400  # 2026-12-04
LINES = ['are you around this weekend?', 'haha yes', 'that shot is so good', 'sending you the link now', 'coffee on thursday?',
         'omg same', 'congrats!!', 'what lens was that', 'see you at the screening', 'lol', 'did you try the new place on ossington',
         'thank you!', 'on my way', 'that was fun', 'let me know when you are back in town']
def thread(folder, others, plan, title=None):
    """plan: list of (sender_is_me, days_ago)."""
    msgs = []
    for i, (mine, ago) in enumerate(plan):
        m = {'sender_name': moj(ME if mine else others[0]), 'timestamp_ms': (END - ago * DAY + rnd.randint(0, 80000)) * 1000,
             'content': moj(rnd.choice(LINES)), 'is_geoblocked_for_viewer': False}
        if i == 1: m['reactions'] = [{'reaction': moj('❤'), 'actor': moj(ME)}]
        if i == 2: m['share'] = {'link': 'https://www.instagram.com/p/FAKE123/', 'share_text': 'fake shared post'}
        msgs.append(m)
    msgs.sort(key=lambda m: -m['timestamp_ms'])
    names = [ME] + others
    dump(f'your_instagram_activity/messages/inbox/{folder}/message_1.json', {
        'participants': [{'name': moj(n)} for n in names], 'messages': msgs,
        'title': moj(title or others[0]), 'is_still_participant': True, 'thread_path': f'inbox/{folder}', 'magic_words': []})
def conv(n_me, n_them, span):
    return [(True, rnd.randint(0, span)) for _ in range(n_me)] + [(False, rnd.randint(0, span)) for _ in range(n_them)]
# two-way
thread('maya.builds_17843512345', ['Maya Chen'], conv(14, 12, 60))
thread('priya.draws_17841122334', ['Priya Nair'], conv(9, 11, 120))
thread('lena.films_17840099887', ['Lena Park'], conv(6, 5, 200))
thread('hanatremblay_17846655443', ['Hana Tremblay'], conv(3, 4, 400))   # folder is the squashed display name
thread('andre.draws_17845544332', ['André Dubois'], conv(2, 2, 300))
# one-way
thread('omarhaddad_17847788990', ['Omar Haddad'], conv(0, 2, 500))
thread('zara_eats_17849900112', ['Zara Okoye'], conv(3, 0, 700))
# a name that matches nobody Jordan follows: skipped rather than guessed
thread('sam.k.photo_17842233445', ['Sam Kowalski'], conv(1, 2, 90))
# group thread: must be ignored
thread('weekendcrew_17840011223', ['Maya Chen', 'Priya Nair', 'Omar Haddad'], conv(5, 9, 30), title='weekend crew')
# a message request from a stranger: not in the inbox, ignored
dump('your_instagram_activity/messages/message_requests/promo.account_17840000001/message_1.json', {
    'participants': [{'name': 'Promo Account'}, {'name': ME}],
    'messages': [{'sender_name': 'Promo Account', 'timestamp_ms': (END - 3 * DAY) * 1000, 'content': 'collab? dm for rates'}]})

def ts(ago): return END - ago * DAY + rnd.randint(0, 80000)
def likes(users):
    return [{'title': u, 'string_list_data': [{'href': f'https://www.instagram.com/p/FAKE{rnd.randint(1000,9999)}/', 'value': moj('\U0001F44D'), 'timestamp': ts(rnd.randint(1, 600))}]}
            for u, n in users for _ in range(n)]
liked = [('maya.builds', 9), ('priya.draws', 7), ('lena.films', 6), ('tiff_net', 5), ('raptors', 4), ('cbc', 2), ('blogto', 3),
         ('arjun.films', 4), ('elif_eats', 3), ('hugo_diaries', 2), ('parkdale.diaries', 3), ('chloe.draws', 2), ('ines.dubois', 1),
         ('hana.tremblay', 2), ('not.followed.brand', 3)]
rnd.shuffle(liked)
dump('your_instagram_activity/likes/liked_posts.json', {'likes_media_likes': likes(liked)})
dump('your_instagram_activity/likes/liked_comments.json', {'likes_comment_likes': likes([('lena.films', 2), ('maya.builds', 1)])})
def comment(owner):
    return {'media_list_data': [{'uri': ''}], 'string_map_data': {
        'Comment': {'value': moj(rnd.choice(['so good', 'need this', 'the colours!!', 'congrats \U0001F389', 'when is the next one']))},
        'Media Owner': {'value': owner}, 'Time': {'timestamp': ts(rnd.randint(1, 500))}}}
dump('your_instagram_activity/comments/post_comments_1.json',
     [comment(u) for u, n in [('lena.films', 3), ('priya.draws', 2), ('arjun.films', 2), ('hugo.frames', 1), ('maya.builds', 1)] for _ in range(n)])
dump('your_instagram_activity/comments/reels_comments.json',
     {'comments_reels_comments': [comment(u) for u in ['lena.films', 'tiff_net']]})
dump('your_instagram_activity/story_interactions/story_likes.json',
     {'story_activities_story_likes': [{'title': u, 'string_list_data': [{'timestamp': ts(rnd.randint(1, 200))}]}
                                        for u, n in [('maya.builds', 6), ('hana_builds', 3), ('to_beats', 2), ('daily.co', 1), ('harbour.club', 2), ('omarhaddad', 1)] for _ in range(n)]})
dump('ads_information/instagram_ads_and_businesses/other_categories_used_to_reach_you.json', {
    'label_values': [{'label': 'Name', 'vec': [{'value': moj(t)} for t in
        ['Design', 'Film', 'Photography', 'Cafés', 'Startups', 'Basketball', 'Illustration', 'Toronto events']]}],
    'fbid': '0000000000'})
dump('personal_information/personal_information/personal_information.json', {'profile_user': [{
    'media_map_data': {}, 'string_map_data': {
        'Username': {'href': '', 'value': 'jordan.avery', 'timestamp': 0},
        'Name': {'href': '', 'value': ME, 'timestamp': 0},
        'Private Account': {'href': '', 'value': 'False', 'timestamp': 0}}}]})

import zipfile
def build_zip(src, out):
    files = []
    for d, _, fs in os.walk(src):
        for f in fs: files.append(os.path.relpath(os.path.join(d, f), src))
    files.sort(key=lambda r: (not r.startswith('connections/'), r))
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for r in files:
            zi = zipfile.ZipInfo(r, (2026, 12, 5, 12, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(zi, open(os.path.join(src, r), 'rb').read())
build_zip(root, sys.argv[2])
